-- =====================================================================
-- Módulos de administración: super admin, datos del sitio, reseñas y
-- adjuntos obligatorios del formulario de intake.
--
-- Correr en el SQL Editor de Supabase DESPUÉS de schema.sql.
-- Es idempotente: se puede volver a correr sin perder datos.
--
--   1. Rol `super_admin` + helpers is_admin() / is_super_admin()
--   2. site_settings  → datos del despacho editables desde la app
--   3. site_reviews   → comentarios/reseñas que salen en la landing
--   4. intake_attachments + bucket `intake-docs` → fotos de ID, tarjeta de
--      SSN y cheque anulado que el cliente adjunta a su declaración
-- =====================================================================


-- =====================================================================
-- 1. ROLES
-- =====================================================================

-- Añade 'super_admin' a los roles permitidos.
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles
  add constraint profiles_role_check
  check (role in ('client', 'preparer', 'admin', 'super_admin'));

-- Staff = todo el que puede ver expedientes de clientes.
create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid()
      and p.role in ('preparer', 'admin', 'super_admin')
  );
$$;

-- Admin = puede editar contenido del sitio (datos del despacho, reseñas).
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role in ('admin', 'super_admin')
  );
$$;

-- Super admin = además puede gestionar usuarios y cambiar roles.
create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'super_admin'
  );
$$;

-- Sólo el super admin puede cambiar el rol de alguien. Sin esto, cualquier
-- staff con permiso de update sobre profiles podría auto-promoverse.
-- Excepciones: llamadas sin sesión (SQL Editor / service_role) y el arranque,
-- mientras todavía no exista ningún super_admin.
create or replace function public.guard_role_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if auth.uid() is null then
      return new; -- service_role / SQL Editor
    end if;
    if not public.is_super_admin()
       and exists (select 1 from public.profiles where role = 'super_admin') then
      raise exception 'Solo un super_admin puede cambiar el rol de un usuario';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_role on public.profiles;
create trigger trg_profiles_guard_role
  before update of role on public.profiles
  for each row execute function public.guard_role_change();

-- Desactivar una cuenta sin borrarla (el guard de login la rechaza).
alter table public.profiles add column if not exists is_active boolean not null default true;


-- =====================================================================
-- 2. site_settings — datos del despacho, editables desde la app
--    Una sola fila (id = 1). El front cae a environment.business si la
--    consulta falla o la fila no existe, así que la página nunca se rompe.
-- =====================================================================

create table if not exists public.site_settings (
  id                    int primary key default 1 check (id = 1),

  -- Marca
  brand_name            text not null default 'Qualitech Professional Services',
  brand_short_name      text not null default 'Qualitech',
  brand_initials        text not null default 'QT',

  -- Contacto
  address_line1         text not null default '671 Adams St, Suite #1',
  address_line2         text not null default 'Boston, MA 02122',
  map_query             text not null default '671 Adams St Suite 1, Boston, MA 02122',
  phone                 text not null default '(617) 288-1333',
  phone_href            text not null default '+16172881333',
  fax                   text default '(617) 249-1859',
  email                 text not null default 'qualitech@qualitechboston.com',
  whatsapp_number       text default '16175124882',
  messenger_url         text default 'https://m.me/qualitechtaxservices',
  marketing_site        text default 'https://www.qualitechboston.com',

  -- Horario
  hours_weekdays        text not null default '10:00 AM – 6:00 PM',
  hours_saturday        text default '10:00 AM – 5:00 PM',
  hours_sunday          text default '',

  -- Cifras de la landing
  years_experience      int not null default 26,
  clients_served        int not null default 550,

  -- Temporada de impuestos
  tax_year              int not null default 2025,           -- año que se está declarando
  season_open_date      text default 'January 27, 2026',     -- '' oculta la franja
  documents_lead_weeks  int not null default 2,              -- protocolo de entrega

  updated_at            timestamptz not null default now(),
  updated_by            uuid references auth.users(id)
);

insert into public.site_settings (id) values (1) on conflict (id) do nothing;

drop trigger if exists trg_site_settings_updated on public.site_settings;
create trigger trg_site_settings_updated before update on public.site_settings
  for each row execute function public.set_updated_at();

alter table public.site_settings enable row level security;

-- Lectura pública: la landing la necesita antes de que nadie inicie sesión.
drop policy if exists site_settings_select_public on public.site_settings;
create policy site_settings_select_public on public.site_settings
  for select to anon, authenticated using (true);

drop policy if exists site_settings_update_admin on public.site_settings;
create policy site_settings_update_admin on public.site_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.site_settings to anon, authenticated;
grant update on public.site_settings to authenticated;


-- =====================================================================
-- 3. site_reviews — comentarios que se muestran en la landing
--    Los administra el staff; no hay envío público (decisión de producto).
-- =====================================================================

create table if not exists public.site_reviews (
  id           uuid primary key default gen_random_uuid(),
  author       text not null,
  role_label   text,                 -- opcional: "Cliente desde 2018", "Trucking LLC"
  rating       int not null default 5 check (rating between 1 and 5),
  text_en      text not null default '',
  text_es      text not null default '',
  is_published boolean not null default true,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create index if not exists idx_site_reviews_pub on public.site_reviews(is_published, sort_order);

drop trigger if exists trg_site_reviews_updated on public.site_reviews;
create trigger trg_site_reviews_updated before update on public.site_reviews
  for each row execute function public.set_updated_at();

alter table public.site_reviews enable row level security;

-- Público: sólo las publicadas. Staff: todas (para poder despublicar y ver).
drop policy if exists site_reviews_select_public on public.site_reviews;
create policy site_reviews_select_public on public.site_reviews
  for select to anon, authenticated using (is_published or public.is_staff());

drop policy if exists site_reviews_write_admin on public.site_reviews;
create policy site_reviews_write_admin on public.site_reviews
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.site_reviews to anon, authenticated;
grant insert, update, delete on public.site_reviews to authenticated;

-- Semilla: las reseñas publicadas hoy en qualitechboston.com.
insert into public.site_reviews (author, rating, text_en, text_es, sort_order)
select * from (values
  ('Sophia Sophie', 5,
   'Always genuine and cares that her clients are satisfied. I recommend her with no reservations. I travel super far to make sure she takes care of all my company and personal taxes. You won''t regret it, well worth it.',
   'Siempre auténtica y le importa que sus clientes queden satisfechos. La recomiendo sin reservas. Viajo lejísimos para asegurarme de que ella se encargue de los impuestos de mi empresa y los personales. No se van a arrepentir, vale la pena.', 10),
  ('Royal Blue', 5, 'I come every year. She is very professional.',
   'Vengo todos los años. Es muy profesional.', 20),
  ('Peter Jukovski', 5, 'Steffani is very detailed and passionate about her job.',
   'Steffani es muy detallista y apasionada por su trabajo.', 30),
  ('Amber Martinez', 5,
   'This business has been amazing with handling my taxes. Steffanie is thorough, efficient, affordable, and very sweet! You can definitely trust Qualitech with your needs!',
   'Este negocio ha sido excelente manejando mis impuestos. Steffanie es minuciosa, eficiente, accesible y muy amable. ¡Definitivamente puede confiarle sus asuntos a Qualitech!', 40),
  ('Trucking LLC', 5, 'The best!', '¡Los mejores!', 50),
  ('Bob Kelley', 5, 'Fast and efficient tax prep. Reasonably priced. Street parking available.',
   'Preparación de taxes rápida y eficiente. Precio razonable. Hay parqueo en la calle.', 60)
) as seed(author, rating, text_en, text_es, sort_order)
where not exists (select 1 from public.site_reviews);


-- =====================================================================
-- 4. intake_attachments — fotos que el cliente adjunta a su declaración
--    (identificación, tarjeta de SSN, cheque anulado, documentos de los
--    dependientes). Datos MUY sensibles: bucket privado + RLS por dueño.
-- =====================================================================

create table if not exists public.intake_attachments (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references auth.users(id) on delete cascade,
  form_id       uuid references public.tax_forms(id) on delete cascade,
  tax_year      int,
  -- a quién pertenece el documento
  subject       text not null default 'taxpayer'
                check (subject in ('taxpayer', 'spouse', 'dependent')),
  subject_index int,                    -- posición del dependiente (0-based)
  subject_name  text,                   -- nombre tal como se escribió en el formulario
  -- qué documento es
  kind          text not null
                check (kind in ('id_photo', 'ssn_photo', 'void_check', 'proof_address', 'other')),
  file_name     text not null,
  storage_path  text not null,
  mime_type     text,
  size_bytes    bigint,
  uploaded_by   uuid references auth.users(id),
  created_at    timestamptz not null default now()
);

create index if not exists idx_intake_attachments_user on public.intake_attachments(user_id, tax_year);
create index if not exists idx_intake_attachments_form on public.intake_attachments(form_id);

alter table public.intake_attachments enable row level security;

drop policy if exists intake_attachments_select on public.intake_attachments;
create policy intake_attachments_select on public.intake_attachments
  for select to authenticated using (user_id = auth.uid() or public.is_staff());

drop policy if exists intake_attachments_insert on public.intake_attachments;
create policy intake_attachments_insert on public.intake_attachments
  for insert to authenticated with check (user_id = auth.uid() or public.is_staff());

drop policy if exists intake_attachments_delete on public.intake_attachments;
create policy intake_attachments_delete on public.intake_attachments
  for delete to authenticated using (user_id = auth.uid() or public.is_staff());

grant select, insert, delete on public.intake_attachments to authenticated;

-- Bucket privado para las fotos del intake.
insert into storage.buckets (id, name, public)
values ('intake-docs', 'intake-docs', false)
on conflict (id) do nothing;

-- El cliente sube y lee sólo dentro de su propia carpeta (<uid>/...).
drop policy if exists "intake docs owner write" on storage.objects;
create policy "intake docs owner write" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'intake-docs'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "intake docs owner read" on storage.objects;
create policy "intake docs owner read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'intake-docs'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.is_staff())
  );

drop policy if exists "intake docs staff manage" on storage.objects;
create policy "intake docs staff manage" on storage.objects
  for all to authenticated
  using (bucket_id = 'intake-docs' and public.is_staff())
  with check (bucket_id = 'intake-docs' and public.is_staff());


-- =====================================================================
-- 5. Nombrar al primer super admin (correr una vez, con tu correo)
-- =====================================================================
-- update public.profiles set role = 'super_admin' where email = 'tu@correo.com';
--
-- Mientras no exista ningún super_admin, el trigger deja cambiar roles
-- libremente para poder arrancar. En cuanto exista uno, sólo él puede.
