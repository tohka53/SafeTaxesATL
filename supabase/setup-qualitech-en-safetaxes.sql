-- =====================================================================
-- PUESTA AL DÍA DEL PROYECTO SUPABASE DE SAFETAXES PARA QUALITECH
--
-- Pegar ENTERO en el SQL Editor de Supabase y ejecutar una sola vez.
-- (Se puede repetir sin romper nada: todo lleva `if not exists`,
--  `or replace` o `on conflict`.)
--
-- Contiene, en orden:
--   1. migration-admin-modules.sql  → rol super_admin, site_settings,
--                                     site_reviews, intake_attachments
--   2. migration-chat.sql           → asistente, conversaciones y horario
--   3. migration-qualitech-forms.sql→ los 6 formularios de Qualitech
--   4. Promoción de la cuenta principal a super_admin
--
-- OJO (esto SÍ pisa datos): el paso 3 hace UPSERT por id sobre
-- form_definitions con los ids schedule_c, real_estate, business_intake,
-- daycare, employee y payroll — los mismos que traía SafeTaxes. Las
-- versiones viejas de esos 6 formularios quedan reemplazadas por las de
-- Qualitech, incluidos los cambios hechos desde el Form Builder.
-- Si quieres conservarlas, exporta antes:
--     select id, es, en, sections from public.form_definitions;
-- =====================================================================


-- =====================================================================
-- PASO 1 de 4 ─────────────────────────────────── migration-admin-modules
-- =====================================================================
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


-- =====================================================================
-- PASO 2 de 4 ────────────────────────────────────────── migration-chat
-- =====================================================================
-- =====================================================================
-- Chat: asistente de dudas + bandeja del despacho + hilo interno del cliente
--
-- Correr en el SQL Editor DESPUÉS de schema.sql y migration-admin-modules.sql.
-- Es idempotente.
--
--   1. Horario de atención del chat (columnas nuevas en site_settings)
--   2. chat_kb            → base de conocimiento que responde el bot
--   3. chat_conversations → una conversación (visitante anónimo o cliente)
--   4. chat_messages      → los mensajes
--   5. RPCs para el visitante anónimo (no hay auth.uid() al que atarse)
--   6. Limpieza de conversaciones anónimas viejas
--
-- MODELO DE SEGURIDAD, en corto:
--   · Cliente con cuenta → RLS normal: ve su hilo, el staff ve todos.
--   · Visitante anónimo  → NO tiene permiso de lectura sobre las tablas.
--     Su navegador guarda un `visitor_token` aleatorio y todo pasa por
--     funciones security definer que exigen ese token. El token es el
--     secreto: sin él no se puede leer ni escribir en esa conversación.
--     Así no existe ninguna política "anon puede leer" que se pueda abusar.
-- =====================================================================


-- =====================================================================
-- 1. Horario del chat (vive junto al resto de datos del despacho)
-- =====================================================================

alter table public.site_settings
  add column if not exists chat_enabled  boolean not null default true,
  add column if not exists chat_timezone text    not null default 'America/New_York',
  -- Franja por día. null = cerrado. Formato 24 h "HH:MM".
  add column if not exists chat_hours    jsonb   not null default '{
    "mon": ["10:00", "18:00"],
    "tue": ["10:00", "18:00"],
    "wed": ["10:00", "18:00"],
    "thu": ["10:00", "18:00"],
    "fri": ["10:00", "18:00"],
    "sat": ["10:00", "17:00"],
    "sun": null
  }'::jsonb;


-- =====================================================================
-- 2. chat_kb — preguntas y respuestas que el bot sabe contestar
--    Lectura pública (el widget la carga y busca en el navegador);
--    escritura sólo admin.
-- =====================================================================

create table if not exists public.chat_kb (
  id          uuid primary key default gen_random_uuid(),
  -- Para agrupar en el panel: 'forms', 'documents', 'process', 'office'…
  category    text not null default 'general',
  question_es text not null,
  question_en text not null,
  answer_es   text not null,
  answer_en   text not null,
  -- Palabras sueltas que también deben hacer coincidir esta entrada
  -- ("w2", "dependiente", "cita", "reembolso"…). Sin acentos, en minúscula.
  keywords    text not null default '',
  is_active   boolean not null default true,
  sort_order  int not null default 0,
  -- Cuántas veces la usó el bot: sirve para saber qué preguntan de verdad.
  hit_count   int not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists idx_chat_kb_active on public.chat_kb(is_active, sort_order);

drop trigger if exists trg_chat_kb_updated on public.chat_kb;
create trigger trg_chat_kb_updated before update on public.chat_kb
  for each row execute function public.set_updated_at();

alter table public.chat_kb enable row level security;

drop policy if exists chat_kb_select_public on public.chat_kb;
create policy chat_kb_select_public on public.chat_kb
  for select to anon, authenticated using (is_active or public.is_staff());

drop policy if exists chat_kb_write_admin on public.chat_kb;
create policy chat_kb_write_admin on public.chat_kb
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

grant select on public.chat_kb to anon, authenticated;
grant insert, update, delete on public.chat_kb to authenticated;


-- =====================================================================
-- 3. chat_conversations
-- =====================================================================

create table if not exists public.chat_conversations (
  id             uuid primary key default gen_random_uuid(),

  -- 'public' = widget del sitio (visitante o cliente sin identificar todavía)
  -- 'client' = hilo interno permanente de un cliente con cuenta
  kind           text not null default 'public' check (kind in ('public', 'client')),

  -- Uno de los dos identifica al interlocutor.
  user_id        uuid references auth.users(id) on delete cascade,
  visitor_token  text,

  -- Datos que deja el visitante al escalar (fuera de horario o a petición).
  visitor_name   text,
  visitor_email  text,
  visitor_phone  text,

  --  bot     → lo está atendiendo la base de conocimiento
  --  waiting → pidió una persona y está en cola
  --  human   → un miembro del staff ya respondió
  --  closed  → cerrada
  status         text not null default 'bot'
                 check (status in ('bot', 'waiting', 'human', 'closed')),
  lang           text not null default 'es',

  -- Se llenó fuera del horario de atención: es un recado, no un chat en vivo.
  after_hours    boolean not null default false,
  -- Lead creado a partir de esta conversación, si aplica.
  lead_id        uuid references public.leads(id) on delete set null,

  staff_unread   boolean not null default false,
  client_unread  boolean not null default false,
  last_message_at timestamptz not null default now(),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  closed_at      timestamptz,

  -- O es de un usuario con cuenta, o trae token de visitante. Nunca ninguno.
  constraint chat_conv_owner check (user_id is not null or visitor_token is not null)
);

create unique index if not exists idx_chat_conv_client
  on public.chat_conversations(user_id) where kind = 'client';
create index if not exists idx_chat_conv_token on public.chat_conversations(visitor_token);
create index if not exists idx_chat_conv_inbox
  on public.chat_conversations(status, last_message_at desc);

drop trigger if exists trg_chat_conv_updated on public.chat_conversations;
create trigger trg_chat_conv_updated before update on public.chat_conversations
  for each row execute function public.set_updated_at();

alter table public.chat_conversations enable row level security;

-- Sólo el dueño con cuenta y el staff. El visitante anónimo NO entra por aquí:
-- va por las funciones del punto 5.
drop policy if exists chat_conv_select on public.chat_conversations;
create policy chat_conv_select on public.chat_conversations
  for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

drop policy if exists chat_conv_insert on public.chat_conversations;
create policy chat_conv_insert on public.chat_conversations
  for insert to authenticated
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists chat_conv_update on public.chat_conversations;
create policy chat_conv_update on public.chat_conversations
  for update to authenticated
  using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

drop policy if exists chat_conv_delete_staff on public.chat_conversations;
create policy chat_conv_delete_staff on public.chat_conversations
  for delete to authenticated using (public.is_staff());

grant select, insert, update on public.chat_conversations to authenticated;
grant delete on public.chat_conversations to authenticated;


-- =====================================================================
-- 4. chat_messages
-- =====================================================================

create table if not exists public.chat_messages (
  id              uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  --  visitor → anónimo del sitio
  --  client  → usuario con cuenta
  --  bot     → respuesta de la base de conocimiento
  --  staff   → alguien del despacho
  --  system  → avisos ("estamos fuera de horario", "te pasamos con una persona")
  sender          text not null check (sender in ('visitor', 'client', 'bot', 'staff', 'system')),
  sender_id       uuid references auth.users(id) on delete set null,
  body            text not null,
  -- Qué entrada de la base respondió, si fue el bot.
  kb_id           uuid references public.chat_kb(id) on delete set null,
  created_at      timestamptz not null default now()
);

create index if not exists idx_chat_messages_conv
  on public.chat_messages(conversation_id, created_at);

alter table public.chat_messages enable row level security;

drop policy if exists chat_msg_select on public.chat_messages;
create policy chat_msg_select on public.chat_messages
  for select to authenticated
  using (
    public.is_staff()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

drop policy if exists chat_msg_insert on public.chat_messages;
create policy chat_msg_insert on public.chat_messages
  for insert to authenticated
  with check (
    public.is_staff()
    or exists (
      select 1 from public.chat_conversations c
      where c.id = conversation_id and c.user_id = auth.uid()
    )
  );

grant select, insert on public.chat_messages to authenticated;


-- =====================================================================
-- 5. Funciones para el visitante anónimo
--    El token es el secreto que lo autoriza. Son security definer: se
--    saltan RLS a propósito, pero cada una comprueba el token primero.
-- =====================================================================

-- Abre (o recupera) la conversación de este navegador.
create or replace function public.chat_open(
  p_token text,
  p_lang  text default 'es'
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_token is null or length(p_token) < 20 then
    raise exception 'Token de visitante inválido';
  end if;

  select id into v_id
  from public.chat_conversations
  where visitor_token = p_token and kind = 'public' and status <> 'closed'
  order by created_at desc
  limit 1;

  if v_id is null then
    insert into public.chat_conversations (kind, visitor_token, lang)
    values ('public', p_token, coalesce(p_lang, 'es'))
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

-- Devuelve los mensajes de esa conversación (sólo con el token correcto).
create or replace function public.chat_thread(p_token text, p_conversation uuid)
returns table (
  id uuid,
  sender text,
  body text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.chat_conversations c
    where c.id = p_conversation and c.visitor_token = p_token
  ) then
    raise exception 'Conversación no encontrada';
  end if;

  return query
    select m.id, m.sender, m.body, m.created_at
    from public.chat_messages m
    where m.conversation_id = p_conversation
    order by m.created_at;
end;
$$;

-- Guarda un mensaje del visitante (o del bot, en su nombre).
create or replace function public.chat_post(
  p_token        text,
  p_conversation uuid,
  p_body         text,
  p_sender       text default 'visitor',
  p_kb_id        uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if p_sender not in ('visitor', 'bot', 'system') then
    raise exception 'Remitente no permitido';
  end if;
  if not exists (
    select 1 from public.chat_conversations c
    where c.id = p_conversation and c.visitor_token = p_token and c.status <> 'closed'
  ) then
    raise exception 'Conversación no encontrada';
  end if;
  if coalesce(length(trim(p_body)), 0) = 0 then
    raise exception 'Mensaje vacío';
  end if;
  if length(p_body) > 4000 then
    raise exception 'Mensaje demasiado largo';
  end if;

  insert into public.chat_messages (conversation_id, sender, body, kb_id)
  values (p_conversation, p_sender, left(p_body, 4000), p_kb_id)
  returning id into v_id;

  update public.chat_conversations
     set last_message_at = now(),
         staff_unread = case when p_sender = 'visitor' then true else staff_unread end
   where id = p_conversation;

  return v_id;
end;
$$;

-- El visitante pide hablar con una persona y deja sus datos.
create or replace function public.chat_escalate(
  p_token        text,
  p_conversation uuid,
  p_name         text,
  p_email        text,
  p_phone        text,
  p_after_hours  boolean default false
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from public.chat_conversations c
    where c.id = p_conversation and c.visitor_token = p_token
  ) then
    raise exception 'Conversación no encontrada';
  end if;

  update public.chat_conversations
     set visitor_name  = nullif(trim(p_name), ''),
         visitor_email = nullif(lower(trim(p_email)), ''),
         visitor_phone = nullif(trim(p_phone), ''),
         status        = 'waiting',
         after_hours   = p_after_hours,
         staff_unread  = true,
         last_message_at = now()
   where id = p_conversation;
end;
$$;

-- Suma 1 al contador de la entrada que usó el bot (para saber qué se pregunta).
create or replace function public.chat_kb_hit(p_id uuid)
returns void
language sql
security definer
set search_path = public
as $$
  update public.chat_kb set hit_count = hit_count + 1 where id = p_id;
$$;

grant execute on function public.chat_open(text, text)                      to anon, authenticated;
grant execute on function public.chat_thread(text, uuid)                    to anon, authenticated;
grant execute on function public.chat_post(text, uuid, text, text, uuid)    to anon, authenticated;
grant execute on function public.chat_escalate(text, uuid, text, text, text, boolean) to anon, authenticated;
grant execute on function public.chat_kb_hit(uuid)                          to anon, authenticated;


-- =====================================================================
-- 6. Retención de conversaciones anónimas
--    Guardan lo que la gente escribe sin haber aceptado nada: no tiene
--    sentido conservarlas para siempre. Esto borra las que ya se cerraron
--    o quedaron mudas hace más de 90 días, salvo que se convirtieran en
--    lead (ahí el dato ya vive en `leads`).
--
--    Correr a mano de vez en cuando, o programarlo con pg_cron:
--      select cron.schedule('chat-cleanup', '0 4 * * 0',
--                           $$select public.chat_purge_anonymous(90)$$);
-- =====================================================================

create or replace function public.chat_purge_anonymous(p_days int default 90)
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count int;
begin
  with gone as (
    delete from public.chat_conversations
     where kind = 'public'
       and user_id is null
       and lead_id is null
       and last_message_at < now() - make_interval(days => greatest(p_days, 1))
    returning 1
  )
  select count(*) into v_count from gone;
  return v_count;
end;
$$;


-- =====================================================================
-- 7. Semilla de la base de conocimiento (bilingüe)
--    Sólo procedimiento y logística — nada que se parezca a consejo fiscal.
--    El despacho la edita desde Administración → Asistente.
-- =====================================================================

insert into public.chat_kb (category, question_es, question_en, answer_es, answer_en, keywords, sort_order)
select * from (values
  ('office',
   '¿Cuál es el horario y dónde están?',
   'What are your hours and where are you?',
   'Estamos en 671 Adams St, Suite #1, Boston, MA 02122. Lunes a viernes de 10:00 AM a 6:00 PM y sábados de 10:00 AM a 5:00 PM. El teléfono es (617) 288-1333.',
   'We are at 671 Adams St, Suite #1, Boston, MA 02122. Monday to Friday 10:00 AM–6:00 PM and Saturday 10:00 AM–5:00 PM. Our phone is (617) 288-1333.',
   'horario hora direccion oficina donde ubicacion telefono hours address location phone open', 10),

  ('documents',
   '¿Qué documentos necesito llevar?',
   'What documents do I need to bring?',
   'Lo habitual: su identificación con foto y su tarjeta de Seguro Social (o carta del ITIN), los W-2 y 1099 del año, el 1095-A si compró seguro por el marketplace, y los documentos de sus dependientes. Si quiere depósito directo, traiga también un cheque anulado. Necesitamos todo dos semanas antes de su cita.',
   'The usual set: your photo ID and Social Security card (or ITIN letter), your W-2s and 1099s for the year, your 1095-A if you bought marketplace insurance, and your dependents'' documents. For direct deposit, bring a voided check too. We need everything two weeks before your appointment.',
   'documentos papeles traer w2 1099 1095 identificacion documents bring paperwork', 20),

  ('process',
   '¿Cuánto tardan en hacer mi declaración?',
   'How long does my return take?',
   'Una vez que tenemos todos sus documentos, la preparación normalmente toma unos días. Le avisamos cuando esté lista para que la revise antes de presentarla. Puede seguir el avance desde su cuenta, en "Estado de taxes".',
   'Once we have all your documents, preparing the return usually takes a few days. We let you know when it is ready for you to review before we file it. You can follow the progress from your account, under "Tax status".',
   'cuanto tarda tiempo demora listo estado avance how long time status progress ready', 30),

  ('process',
   '¿Cómo les envío mis documentos?',
   'How do I send you my documents?',
   'Cuatro formas: en persona en la oficina, por correo electrónico a qualitech@qualitechboston.com, por fax al (617) 249-1859, o por correo postal. Si crea su cuenta aquí, también puede subirlos directo a su expediente, que es lo más seguro.',
   'Four ways: drop them off at the office, email them to qualitech@qualitechboston.com, fax them to (617) 249-1859, or send them by mail. If you create an account here you can also upload them straight to your file, which is the safest option.',
   'enviar mandar documentos subir correo fax email send upload deliver', 40),

  ('forms',
   '¿Qué formulario tengo que llenar?',
   'Which form do I need to fill out?',
   'Depende de su caso: si es cliente nuevo, el "Formulario de cliente nuevo". Si trabaja por cuenta propia, el Schedule C. Si renta propiedades, el de propietarios de multifamiliares. Si tiene guardería, el de deducciones de guardería. Para negocios nuevos, el de registro de negocio; y para nómina, el de alta de empresa y el de alta de empleado. Los tiene todos en la página de Formularios.',
   'It depends on your situation: new clients start with the "New Customer Form". Self-employed, Schedule C. Rental property, the multifamily property owners form. Daycare, the daycare deductions form. New businesses use the business intake form, and for payroll there is a company setup form and an employee setup sheet. They are all on the Forms page.',
   'formulario cual llenar schedule c negocio nomina guarderia form which fill', 50),

  ('forms',
   '¿Puedo llenar los formularios en línea?',
   'Can I fill out the forms online?',
   'Sí. Todos los formularios están en la página de Formularios y se llenan aquí mismo. Al enviarlos quedan guardados en nuestro sistema y se descarga una copia en PDF en su dispositivo. Si crea una cuenta, puede guardarlos como borrador y terminarlos después.',
   'Yes. Every form is on the Forms page and you fill it in right here. When you submit, it is saved in our system and a PDF copy downloads to your device. If you create an account you can save drafts and finish later.',
   'llenar linea online formulario guardar borrador fill online forms draft', 60),

  ('process',
   'Tengo dependientes, ¿qué necesito?',
   'I have dependents, what do I need?',
   'De cada dependiente necesitamos nombre completo, fecha de nacimiento, número de Seguro Social, y foto de su identificación y de su tarjeta de Seguro Social. También ayudan los documentos de respaldo: constancia escolar, carta de la guardería o comprobante del seguro médico. El formulario se lo va pidiendo paso a paso.',
   'For each dependent we need their full name, date of birth, Social Security number, and a photo of their ID and Social Security card. Supporting documents help too: a school letter, a childcare letter, or insurance enrollment. The form walks you through it.',
   'dependiente dependientes hijos ninos hijo nino dependents children kids', 70),

  ('office',
   '¿Necesito cita?',
   'Do I need an appointment?',
   'Es lo mejor, sobre todo en temporada. Llame al (617) 288-1333 para agendar. Recuerde que necesitamos sus formularios de impuestos dos semanas antes de la cita para tener todo listo.',
   'It is better to have one, especially during the season. Call (617) 288-1333 to schedule. Remember we need your tax forms two weeks before your appointment so everything is ready.',
   'cita agendar appointment schedule reservar turno', 80),

  ('process',
   '¿Cuánto cuesta?',
   'How much does it cost?',
   'El precio depende de lo que incluya su declaración, así que se lo confirmamos antes de empezar. No hay costos ocultos. Llámenos al (617) 288-1333 y le damos el precio de su caso.',
   'The price depends on what your return includes, so we confirm it before starting. There are no hidden costs. Call us at (617) 288-1333 and we will quote your case.',
   'precio costo cuanto cuesta tarifa cobran price cost fee how much charge', 90),

  ('office',
   '¿Atienden en español?',
   'Do you speak Spanish?',
   'Sí, todo el servicio es en español e inglés, incluida la notarización de documentos en español.',
   'Yes, we work in both Spanish and English, including notarizing Spanish-language documents.',
   'espanol ingles idioma bilingue spanish english language', 100),

  ('office',
   '¿Hacen servicio de notario?',
   'Do you offer notary services?',
   'Sí, hay notario público en la oficina, con tarifas competitivas. Entendemos documentos extranjeros en español y podemos notarizarlos sin complicaciones.',
   'Yes, we have a public notary on site with competitive fees. We understand foreign Spanish-language documents and can notarize them without hassle.',
   'notario notaria notarizar notary notarize', 110),

  ('process',
   '¿Y si ya no recuerdo mi contraseña?',
   'What if I forgot my password?',
   'En la pantalla de inicio de sesión toque "¿Olvidó su contraseña?" y le mandamos un enlace a su correo para poner una nueva. El enlace sirve una sola vez y vence en menos de una hora.',
   'On the log in screen tap "Forgot your password?" and we will email you a link to set a new one. The link works once and expires within the hour.',
   'contrasena password olvide recuperar restablecer clave acceso forgot reset login', 120)
) as seed(category, question_es, question_en, answer_es, answer_en, keywords, sort_order)
where not exists (select 1 from public.chat_kb);


-- =====================================================================
-- PASO 3 de 4 ───────────────────────────────  migration-qualitech-forms
-- =====================================================================
-- =====================================================================
-- Formularios de Qualitech Professional Services (seed de form_definitions)
--
-- Reproduce, dentro del sistema, los 6 formularios dinámicos que el despacho
-- publicaba en formsqualitechboston.vercel.app, más el intake de cliente
-- nuevo (ese vive en ClientProfileFormComponent, no en esta tabla).
--
--   /formsc     -> schedule_c       Self Employed Clients (Schedule C)
--   /formprode  -> real_estate      Multifamily Property Owners
--   /formbink   -> business_intake  New Business Customer
--   /formcare   -> daycare          Daycare Deductions
--   /formemp    -> employee         Employee Setup Sheet
--   /formcpay   -> payroll          Company Payroll Setup
--   /formen /formispa -> client_profile (intake EN/ES, componente propio)
--
-- REQUISITOS: correr antes supabase/schema.sql y
-- supabase/migration-form-definitions.sql (crean la tabla y sus políticas).
--
-- CUIDADO: este script hace UPSERT por id. Si el despacho ya editó estos
-- formularios desde el Form Builder, volver a correrlo revierte esos cambios.
-- =====================================================================

insert into public.form_definitions (id, es, en, icon, sections, sort_order)
values
  ('schedule_c', 'Cuenta propia (Schedule C)', 'Self Employed Clients (Schedule C)', '💼', '[{"es":"General","en":"General","fields":[{"name":"taxYear","es":"Año fiscal","en":"Tax year","type":"number"},{"name":"client","es":"Cliente","en":"Client"},{"name":"businessName","es":"Nombre del negocio","en":"Business name"},{"name":"taxId","es":"Tax ID / EIN","en":"Tax ID / EIN"},{"name":"email","es":"Correo","en":"Email","type":"email"},{"name":"cellPhone","es":"Celular","en":"Cell phone","type":"tel"}]},{"es":"Vehículo","en":"Vehicle","fields":[{"name":"vehicleName","es":"Vehículo","en":"Vehicle name"},{"name":"vehicleType","es":"Tipo","en":"Type"},{"name":"beginMileage","es":"Millaje inicial","en":"Begin mileage","type":"number"},{"name":"endMileage","es":"Millaje final","en":"End mileage","type":"number"}]},{"es":"Ingresos","en":"Income","fields":[{"name":"grossReceipts","es":"Ingresos brutos","en":"Gross receipts","type":"money"}]},{"es":"Gastos","en":"Expenses","fields":[{"name":"advertising","es":"Publicidad","en":"Advertising","type":"money"},{"name":"carAndTruck","es":"Auto y camión","en":"Car and truck","type":"money"},{"name":"commissions","es":"Comisiones","en":"Commissions","type":"money"},{"name":"contractLabor","es":"Mano de obra contratada","en":"Contract labor","type":"money"},{"name":"depreciation","es":"Depreciación","en":"Depreciation","type":"money"},{"name":"insurance","es":"Seguro","en":"Insurance","type":"money"},{"name":"legalProfessional","es":"Servicios legales/prof.","en":"Legal & professional","type":"money"},{"name":"licenses","es":"Licencias","en":"Licenses","type":"money"},{"name":"mealsEnt","es":"Comidas","en":"Meals","type":"money"},{"name":"mortgageInterest","es":"Interés hipotecario","en":"Mortgage interest","type":"money"},{"name":"officeExpense","es":"Gastos de oficina","en":"Office expense","type":"money"},{"name":"otherInterest","es":"Otros intereses","en":"Other interest","type":"money"},{"name":"rentLease","es":"Renta/arrendamiento","en":"Rent / lease","type":"money"},{"name":"rentVehicles","es":"Renta vehículos","en":"Rent vehicles","type":"money"},{"name":"rentOtherProperty","es":"Renta otra propiedad","en":"Rent other property","type":"money"},{"name":"repairMaintenance","es":"Reparación/mant.","en":"Repair & maintenance","type":"money"},{"name":"supplies","es":"Suministros","en":"Supplies","type":"money"},{"name":"taxes","es":"Impuestos","en":"Taxes","type":"money"},{"name":"telephone","es":"Teléfono","en":"Telephone","type":"money"},{"name":"travel","es":"Viajes","en":"Travel","type":"money"},{"name":"utilities","es":"Servicios","en":"Utilities","type":"money"},{"name":"wages","es":"Salarios","en":"Wages","type":"money"},{"name":"otherExpenses","es":"Otros gastos","en":"Other expenses","type":"money"},{"name":"totalExpenses","es":"Gastos totales","en":"Total expenses","type":"money"}]}]'::jsonb, 10),
  ('real_estate', 'Propietarios de multifamiliares', 'Multifamily Property Owners', '🏚️', '[{"es":"Propiedad","en":"Property","fields":[{"name":"taxYear","es":"Año fiscal","en":"Tax year","type":"number"},{"name":"propertyAddress1","es":"Dirección de la propiedad","en":"Property address","type":"text","full":true},{"name":"propertyAddress2","es":"Dirección (2)","en":"Property address 2","type":"text","full":true},{"name":"originalCost","es":"Costo original","en":"Original cost","type":"money"},{"name":"grossIncome","es":"Ingreso bruto","en":"Gross income","type":"money"},{"name":"carryforwardLosses","es":"Pérdidas acumuladas","en":"Carryforward losses","type":"money"},{"name":"email","es":"Correo","en":"Email","type":"email"}]},{"es":"Gastos","en":"Expenses","fields":[{"name":"advertising","es":"Publicidad","en":"Advertising","type":"money"},{"name":"autoTravel","es":"Auto y viajes","en":"Auto & travel","type":"money"},{"name":"carpentry","es":"Carpintería","en":"Carpentry","type":"money"},{"name":"cleaningMaintenance","es":"Limpieza/mant.","en":"Cleaning & maintenance","type":"money"},{"name":"commissions","es":"Comisiones","en":"Commissions","type":"money"},{"name":"condoFee","es":"Cuota de condominio","en":"Condo fee","type":"money"},{"name":"contractorLabor","es":"Mano de obra","en":"Contractor labor","type":"money"},{"name":"depreciation","es":"Depreciación","en":"Depreciation","type":"money"},{"name":"electrical","es":"Electricidad","en":"Electrical","type":"money"},{"name":"gas","es":"Gas","en":"Gas","type":"money"},{"name":"heat","es":"Calefacción","en":"Heat","type":"money"},{"name":"insurance","es":"Seguro","en":"Insurance","type":"money"},{"name":"legalFees","es":"Honorarios legales","en":"Legal fees","type":"money"},{"name":"managementFees","es":"Administración","en":"Management fees","type":"money"},{"name":"mortgageInterest","es":"Interés hipotecario","en":"Mortgage interest","type":"money"},{"name":"otherInterest","es":"Otros intereses","en":"Other interest","type":"money"},{"name":"paintingDecorating","es":"Pintura/decoración","en":"Painting & decorating","type":"money"},{"name":"plumbingHeating","es":"Plomería/calefacción","en":"Plumbing & heating","type":"money"},{"name":"realEstateTaxes","es":"Impuestos inmobiliarios","en":"Real estate taxes","type":"money"},{"name":"repair","es":"Reparaciones","en":"Repair","type":"money"},{"name":"supplies","es":"Suministros","en":"Supplies","type":"money"},{"name":"trashSnow","es":"Basura/nieve","en":"Trash & snow","type":"money"},{"name":"utilities","es":"Servicios","en":"Utilities","type":"money"},{"name":"waterSewer","es":"Agua/alcantarillado","en":"Water & sewer","type":"money"},{"name":"others","es":"Otros","en":"Others","type":"money"},{"name":"otherExpense","es":"Otros gastos","en":"Other expense","type":"money"},{"name":"totalExpenses","es":"Gastos totales","en":"Total expenses","type":"money"}]}]'::jsonb, 20),
  ('business_intake', 'Negocio nuevo (Business Intake)', 'New Business Customer', '🏢', '[{"es":"Negocio","en":"Business","fields":[{"name":"businessName","es":"Nombre del negocio","en":"Business name"},{"name":"businessFid","es":"FID / EIN","en":"FID / EIN"},{"name":"fid","es":"FID estatal","en":"State FID"},{"name":"cid","es":"CID","en":"CID"},{"name":"businessStartDate","es":"Fecha de inicio del negocio","en":"Business start date","type":"date"},{"name":"businessAddress","es":"Dirección","en":"Address","type":"text","full":true},{"name":"state","es":"Estado","en":"State","type":"state"},{"name":"city","es":"Ciudad","en":"City","type":"city"},{"name":"zip","es":"Código postal","en":"ZIP"},{"name":"website","es":"Sitio web","en":"Website"}]},{"es":"Contacto","en":"Contact","fields":[{"name":"contactName","es":"Nombre de contacto","en":"Contact name"},{"name":"contactPhone","es":"Tel. contacto","en":"Contact phone","type":"tel"},{"name":"contactCell","es":"Celular contacto","en":"Contact cell","type":"tel"},{"name":"contactFax","es":"Fax contacto","en":"Contact fax","type":"tel"},{"name":"email","es":"Correo de contacto","en":"Contact email","type":"email"},{"name":"bizPhone","es":"Tel. negocio","en":"Business phone","type":"tel"},{"name":"bizCell","es":"Celular negocio","en":"Business cell","type":"tel"},{"name":"bizFax","es":"Fax negocio","en":"Business fax","type":"tel"},{"name":"bizEmail","es":"Correo del negocio","en":"Business email","type":"email"}]},{"es":"Banco","en":"Bank","fields":[{"name":"bankName","es":"Nombre del banco","en":"Bank name","type":"bank"},{"name":"rtn","es":"Número de ruta","en":"Routing number"},{"name":"accountNumber","es":"Número de cuenta","en":"Account number"},{"name":"duaAcct","es":"Cuenta DUA","en":"DUA account"},{"name":"additionalBankInfo","es":"Info bancaria adicional","en":"Additional bank info","type":"textarea","full":true}]},{"es":"Empleados y nómina","en":"Employees & payroll","fields":[{"name":"employees","es":"Empleados","en":"Employees","type":"number"},{"name":"fullTime","es":"Tiempo completo","en":"Full time","type":"number"},{"name":"partTime","es":"Medio tiempo","en":"Part time","type":"number"},{"name":"contractors","es":"Contratistas","en":"Contractors","type":"number"},{"name":"indContractors","es":"Contratistas independientes","en":"Independent contractors","type":"number"},{"name":"hasPayroll","es":"¿Tiene nómina?","en":"Has payroll?","type":"yesno"},{"name":"payrollEmployees","es":"Empleados en nómina","en":"Employees on payroll","type":"number"},{"name":"payrollContractors","es":"Contratistas en nómina","en":"Contractors on payroll","type":"number"},{"name":"bookkeeping","es":"¿Lleva contabilidad?","en":"Bookkeeping?","type":"yesno"}]},{"es":"Accesos a portales","en":"Portal credentials","fields":[{"name":"username","es":"Usuario","en":"Username"},{"name":"password","es":"Contraseña","en":"Password"},{"name":"pin","es":"PIN","en":"PIN"},{"name":"securityQuestion","es":"Pregunta de seguridad","en":"Security question","type":"text","full":true}]}]'::jsonb, 30),
  ('daycare', 'Deducciones de guardería', 'Daycare Deductions', '🧸', '[{"es":"General","en":"General","fields":[{"name":"taxYear","es":"Año fiscal","en":"Tax year","type":"number"},{"name":"businessName","es":"Nombre del negocio","en":"Business name"},{"name":"providerId","es":"ID del proveedor","en":"Provider ID"},{"name":"clientName","es":"Nombre del cliente","en":"Client name"},{"name":"email","es":"Correo","en":"Email","type":"email"},{"name":"preparedBy","es":"Preparado por","en":"Prepared by"}]},{"es":"Niños y pagos","en":"Children & payments","fields":[{"name":"child1Name","es":"Niño 1 — nombre","en":"Child 1 — name"},{"name":"child1Dob","es":"Niño 1 — fecha nac.","en":"Child 1 — DOB","type":"date"},{"name":"child1Amount","es":"Niño 1 — monto pagado","en":"Child 1 — amount paid","type":"money"},{"name":"child2Name","es":"Niño 2 — nombre","en":"Child 2 — name"},{"name":"child2Dob","es":"Niño 2 — fecha nac.","en":"Child 2 — DOB","type":"date"},{"name":"child2Amount","es":"Niño 2 — monto pagado","en":"Child 2 — amount paid","type":"money"},{"name":"child3Name","es":"Niño 3 — nombre","en":"Child 3 — name"},{"name":"child3Dob","es":"Niño 3 — fecha nac.","en":"Child 3 — DOB","type":"date"},{"name":"child3Amount","es":"Niño 3 — monto pagado","en":"Child 3 — amount paid","type":"money"},{"name":"child4Name","es":"Niño 4 — nombre","en":"Child 4 — name"},{"name":"child4Dob","es":"Niño 4 — fecha nac.","en":"Child 4 — DOB","type":"date"},{"name":"child4Amount","es":"Niño 4 — monto pagado","en":"Child 4 — amount paid","type":"money"},{"name":"child5Name","es":"Niño 5 — nombre","en":"Child 5 — name"},{"name":"child5Dob","es":"Niño 5 — fecha nac.","en":"Child 5 — DOB","type":"date"},{"name":"child5Amount","es":"Niño 5 — monto pagado","en":"Child 5 — amount paid","type":"money"},{"name":"child6Name","es":"Niño 6 — nombre","en":"Child 6 — name"},{"name":"child6Dob","es":"Niño 6 — fecha nac.","en":"Child 6 — DOB","type":"date"},{"name":"child6Amount","es":"Niño 6 — monto pagado","en":"Child 6 — amount paid","type":"money"},{"name":"child7Name","es":"Niño 7 — nombre","en":"Child 7 — name"},{"name":"child7Dob","es":"Niño 7 — fecha nac.","en":"Child 7 — DOB","type":"date"},{"name":"child7Amount","es":"Niño 7 — monto pagado","en":"Child 7 — amount paid","type":"money"},{"name":"child8Name","es":"Niño 8 — nombre","en":"Child 8 — name"},{"name":"child8Dob","es":"Niño 8 — fecha nac.","en":"Child 8 — DOB","type":"date"},{"name":"child8Amount","es":"Niño 8 — monto pagado","en":"Child 8 — amount paid","type":"money"},{"name":"child9Name","es":"Niño 9 — nombre","en":"Child 9 — name"},{"name":"child9Dob","es":"Niño 9 — fecha nac.","en":"Child 9 — DOB","type":"date"},{"name":"child9Amount","es":"Niño 9 — monto pagado","en":"Child 9 — amount paid","type":"money"},{"name":"child10Name","es":"Niño 10 — nombre","en":"Child 10 — name"},{"name":"child10Dob","es":"Niño 10 — fecha nac.","en":"Child 10 — DOB","type":"date"},{"name":"child10Amount","es":"Niño 10 — monto pagado","en":"Child 10 — amount paid","type":"money"},{"name":"totalPaid","es":"Total pagado","en":"Total paid","type":"money"},{"name":"notes","es":"Notas","en":"Notes","type":"textarea","full":true}]}]'::jsonb, 40),
  ('employee', 'Alta de empleado', 'Employee Setup Sheet', '👔', '[{"es":"Datos del empleado","en":"Employee data","fields":[{"name":"firstName","es":"Nombre","en":"First name"},{"name":"lastName","es":"Apellido","en":"Last name"},{"name":"company","es":"Empresa","en":"Company name"},{"name":"dob","es":"Fecha de nacimiento","en":"Date of birth","type":"date"},{"name":"ssn","es":"SSN","en":"SSN"},{"name":"email","es":"Correo","en":"Email","type":"email"},{"name":"hireDate","es":"Fecha de contratación","en":"Hire date","type":"date"},{"name":"address","es":"Dirección","en":"Address","type":"text","full":true},{"name":"state","es":"Estado","en":"State","type":"state"},{"name":"city","es":"Ciudad","en":"City","type":"city"},{"name":"zip","es":"Código postal","en":"ZIP"},{"name":"gender","es":"Género","en":"Gender","type":"select","options":[{"value":"male","es":"Masculino","en":"Male"},{"value":"female","es":"Femenino","en":"Female"}]}]},{"es":"Empleo y pago","en":"Employment & pay","fields":[{"name":"payType","es":"Tipo de pago","en":"Pay type","type":"select","options":[{"value":"hourly","es":"Por hora","en":"Hourly"},{"value":"salary","es":"Salario","en":"Salary"}]},{"name":"employmentType","es":"Tipo de empleo","en":"Employment type","type":"select","options":[{"value":"fullTime","es":"Tiempo completo","en":"Full time"},{"value":"partTime","es":"Medio tiempo","en":"Part time"},{"value":"contractor1099","es":"Contratista 1099","en":"1099 contractor"},{"value":"temporary","es":"Temporal","en":"Temporary"}]},{"name":"status","es":"Estado","en":"Status","type":"select","options":[{"value":"active","es":"Activo","en":"Active"},{"value":"newHire","es":"Nueva contratación","en":"New hire"},{"value":"terminated","es":"Terminado","en":"Terminated"},{"value":"inactive","es":"Inactivo","en":"Inactive"}]},{"name":"paymentMethod","es":"Forma de pago","en":"Payment method","type":"select","options":[{"value":"check","es":"Cheque","en":"Check"},{"value":"directDeposit","es":"Depósito directo","en":"Direct deposit"}]},{"name":"regularPayRate","es":"Tarifa regular","en":"Regular pay rate","type":"money"},{"name":"overtimeRate","es":"Tarifa de horas extra","en":"Overtime rate","type":"money"},{"name":"otherRate","es":"Otra tarifa","en":"Other rate","type":"money"}]},{"es":"Depósito directo","en":"Direct deposit","fields":[{"name":"account1Bank","es":"Cuenta 1 — banco","en":"Account 1 — bank","type":"bank"},{"name":"account1Type","es":"Cuenta 1 — tipo","en":"Account 1 — type","type":"select","options":[{"value":"checking","es":"Corriente","en":"Checking"},{"value":"savings","es":"Ahorros","en":"Savings"}]},{"name":"account1Routing","es":"Cuenta 1 — ruta","en":"Account 1 — routing"},{"name":"account1Number","es":"Cuenta 1 — número","en":"Account 1 — number"},{"name":"account1Amount","es":"Cuenta 1 — monto","en":"Account 1 — amount","type":"money"},{"name":"account2Bank","es":"Cuenta 2 — banco","en":"Account 2 — bank","type":"bank"},{"name":"account2Type","es":"Cuenta 2 — tipo","en":"Account 2 — type","type":"select","options":[{"value":"checking","es":"Corriente","en":"Checking"},{"value":"savings","es":"Ahorros","en":"Savings"}]},{"name":"account2Routing","es":"Cuenta 2 — ruta","en":"Account 2 — routing"},{"name":"account2Number","es":"Cuenta 2 — número","en":"Account 2 — number"},{"name":"account2Amount","es":"Cuenta 2 — monto","en":"Account 2 — amount","type":"money"},{"name":"account3Bank","es":"Cuenta 3 — banco","en":"Account 3 — bank","type":"bank"},{"name":"account3Type","es":"Cuenta 3 — tipo","en":"Account 3 — type","type":"select","options":[{"value":"checking","es":"Corriente","en":"Checking"},{"value":"savings","es":"Ahorros","en":"Savings"}]},{"name":"account3Routing","es":"Cuenta 3 — ruta","en":"Account 3 — routing"},{"name":"account3Number","es":"Cuenta 3 — número","en":"Account 3 — number"},{"name":"account3Amount","es":"Cuenta 3 — monto","en":"Account 3 — amount","type":"money"}]},{"es":"Deducciones","en":"Deductions","fields":[{"name":"deduction1Name","es":"Deducción 1 — concepto","en":"Deduction 1 — name"},{"name":"deduction1Type","es":"Deducción 1 — tipo","en":"Deduction 1 — type","type":"select","options":[{"value":"dollar","es":"Monto ($)","en":"Dollar ($)"},{"value":"percent","es":"Porcentaje (%)","en":"Percent (%)"}]},{"name":"deduction1Amount","es":"Deducción 1 — valor","en":"Deduction 1 — amount","type":"money"},{"name":"deduction2Name","es":"Deducción 2 — concepto","en":"Deduction 2 — name"},{"name":"deduction2Type","es":"Deducción 2 — tipo","en":"Deduction 2 — type","type":"select","options":[{"value":"dollar","es":"Monto ($)","en":"Dollar ($)"},{"value":"percent","es":"Porcentaje (%)","en":"Percent (%)"}]},{"name":"deduction2Amount","es":"Deducción 2 — valor","en":"Deduction 2 — amount","type":"money"},{"name":"deduction3Name","es":"Deducción 3 — concepto","en":"Deduction 3 — name"},{"name":"deduction3Type","es":"Deducción 3 — tipo","en":"Deduction 3 — type","type":"select","options":[{"value":"dollar","es":"Monto ($)","en":"Dollar ($)"},{"value":"percent","es":"Porcentaje (%)","en":"Percent (%)"}]},{"name":"deduction3Amount","es":"Deducción 3 — valor","en":"Deduction 3 — amount","type":"money"},{"name":"deduction4Name","es":"Deducción 4 — concepto","en":"Deduction 4 — name"},{"name":"deduction4Type","es":"Deducción 4 — tipo","en":"Deduction 4 — type","type":"select","options":[{"value":"dollar","es":"Monto ($)","en":"Dollar ($)"},{"value":"percent","es":"Porcentaje (%)","en":"Percent (%)"}]},{"name":"deduction4Amount","es":"Deducción 4 — valor","en":"Deduction 4 — amount","type":"money"},{"name":"deduction5Name","es":"Deducción 5 — concepto","en":"Deduction 5 — name"},{"name":"deduction5Type","es":"Deducción 5 — tipo","en":"Deduction 5 — type","type":"select","options":[{"value":"dollar","es":"Monto ($)","en":"Dollar ($)"},{"value":"percent","es":"Porcentaje (%)","en":"Percent (%)"}]},{"name":"deduction5Amount","es":"Deducción 5 — valor","en":"Deduction 5 — amount","type":"money"}]},{"es":"Retención federal (W-4)","en":"Federal withholding (W-4)","fields":[{"name":"federalStatus","es":"Estado civil federal","en":"Federal filing status","type":"select","options":[{"value":"single","es":"Soltero(a) o casado(a) por separado","en":"Single or married filing separately"},{"value":"married","es":"Casado(a) en conjunto","en":"Married filing jointly"},{"value":"hoh","es":"Jefe(a) de familia","en":"Head of household"}]},{"name":"federalChildCredit","es":"Crédito por hijos","en":"Child tax credit","type":"money"},{"name":"federalDependentCredit","es":"Crédito por dependientes","en":"Other dependents credit","type":"money"},{"name":"federalCreditTotal","es":"Total de créditos","en":"Total credits","type":"money"},{"name":"federalOtherIncome","es":"Otros ingresos","en":"Other income","type":"money"},{"name":"federalDeductions","es":"Deducciones","en":"Deductions","type":"money"},{"name":"federalExtraWithholding","es":"Retención adicional","en":"Extra withholding","type":"money"}]},{"es":"Retención estatal","en":"State withholding","fields":[{"name":"stateStatus","es":"Estado civil estatal","en":"State filing status","type":"select","options":[{"value":"single","es":"Soltero(a)","en":"Single"},{"value":"married","es":"Casado(a)","en":"Married"},{"value":"hoh","es":"Jefe(a) de familia","en":"Head of household"},{"value":"other","es":"Otro","en":"Other"}]},{"name":"stateIncomeTaxState","es":"Estado del impuesto sobre la renta","en":"State income tax state","type":"state"},{"name":"stateUnemploymentState","es":"Estado del seguro de desempleo","en":"State unemployment state","type":"state"},{"name":"stateAllowances","es":"Exenciones","en":"Allowances","type":"number"},{"name":"stateAdditionalWithholding","es":"Retención adicional estatal","en":"Additional state withholding","type":"money"}]}]'::jsonb, 50),
  ('payroll', 'Alta de nómina de la empresa', 'Company Payroll Setup', '💵', '[{"es":"Contacto","en":"Contact","fields":[{"name":"contactName","es":"Nombre de contacto","en":"Contact name"},{"name":"contactEmail","es":"Correo de contacto","en":"Contact email","type":"email"},{"name":"businessType","es":"Tipo de empleador","en":"Employer type","type":"select","options":[{"value":"generalBusiness","es":"Negocio general","en":"General business"},{"value":"household","es":"Empleador doméstico","en":"Household"}]},{"name":"paidEmployees","es":"¿Ya pagó empleados este año?","en":"Have you paid employees this year?","type":"yesno"},{"name":"employeeCount","es":"Número de empleados","en":"Number of employees","type":"number"}]},{"es":"Empresa","en":"Company","fields":[{"name":"legalName","es":"Razón social","en":"Legal name"},{"name":"dbaName","es":"Nombre comercial (DBA)","en":"DBA name"},{"name":"entityType","es":"Tipo de entidad","en":"Entity type","type":"select","options":[{"value":"sole","es":"Propietario único","en":"Sole proprietorship"},{"value":"genPartner","es":"Sociedad general","en":"General partnership"},{"value":"limitedPartner","es":"Sociedad limitada","en":"Limited partnership"},{"value":"nonProfit","es":"Organización sin fines de lucro","en":"Non-profit corporation"},{"value":"corp","es":"Corporación","en":"Corporation"},{"value":"llc","es":"Compañía de responsabilidad limitada (LLC)","en":"Limited liability company"},{"value":"other","es":"Otro","en":"Other"}]},{"name":"addressLine1","es":"Dirección","en":"Address","type":"text","full":true},{"name":"addressLine2","es":"Dirección (2)","en":"Address 2","type":"text","full":true},{"name":"addressLine3","es":"Dirección (3)","en":"Address 3","type":"text","full":true}]},{"es":"Calendario de pago","en":"Pay schedule","fields":[{"name":"paySchedule","es":"Frecuencia","en":"Frequency","type":"select","options":[{"value":"weekly","es":"Semanal","en":"Weekly"},{"value":"everyTwoWeeks","es":"Cada dos semanas","en":"Every two weeks"},{"value":"twiceMonth","es":"Dos veces al mes","en":"Twice a month"},{"value":"monthly","es":"Mensual","en":"Monthly"}]},{"name":"startDate","es":"Fecha de inicio","en":"Start date","type":"date"},{"name":"endDate","es":"Fecha de fin","en":"End date","type":"date"},{"name":"firstCheckDate","es":"Primer cheque","en":"First check date","type":"date"},{"name":"hasDeductions","es":"¿Tiene deducciones?","en":"Any deductions?","type":"yesno"},{"name":"hasEarnings","es":"¿Tiene ingresos adicionales?","en":"Any additional earnings?","type":"yesno"}]},{"es":"Cuentas de impuestos","en":"Tax accounts","fields":[{"name":"fein","es":"FEIN","en":"FEIN"},{"name":"futaStatus","es":"FUTA","en":"FUTA","type":"select","options":[{"value":"subject","es":"Sujeto","en":"Subject"},{"value":"exempt","es":"Exento","en":"Exempt"}]},{"name":"form943","es":"¿Presenta el formulario 943?","en":"Files form 943?","type":"yesno"},{"name":"stateIncomeTaxState1","es":"Estado — impuesto sobre la renta (1)","en":"State income tax state (1)","type":"state"},{"name":"stateIncomeTaxId1","es":"ID de impuesto sobre la renta (1)","en":"State income tax ID (1)"},{"name":"stateIncomeTaxState2","es":"Estado — impuesto sobre la renta (2)","en":"State income tax state (2)","type":"state"},{"name":"stateIncomeTaxId2","es":"ID de impuesto sobre la renta (2)","en":"State income tax ID (2)"},{"name":"stateUnemploymentTaxId1","es":"ID de desempleo estatal (1)","en":"State unemployment tax ID (1)"},{"name":"suiRate1","es":"Tasa SUI (1)","en":"SUI rate (1)"},{"name":"stateUnemploymentTaxId2","es":"ID de desempleo estatal (2)","en":"State unemployment tax ID (2)"},{"name":"suiRate2","es":"Tasa SUI (2)","en":"SUI rate (2)"}]},{"es":"Banco","en":"Bank","fields":[{"name":"bankName","es":"Nombre del banco","en":"Bank name","type":"bank"},{"name":"routingNumber","es":"Número de ruta","en":"Routing number"},{"name":"accountNumber","es":"Número de cuenta","en":"Account number"}]},{"es":"Empleador doméstico","en":"Household employer","fields":[{"name":"hhFilingStatus","es":"Estado civil fiscal","en":"Filing status","type":"select","options":[{"value":"single","es":"Soltero(a)","en":"Single"},{"value":"joint","es":"Casado(a) en conjunto","en":"Married filing jointly"}]},{"name":"primaryTaxFilerName","es":"Declarante principal — nombre","en":"Primary tax filer — name"},{"name":"primaryTaxFilerSSN","es":"Declarante principal — SSN","en":"Primary tax filer — SSN"},{"name":"otherTaxFilerName","es":"Otro declarante — nombre","en":"Other tax filer — name"},{"name":"otherTaxFilerSSN","es":"Otro declarante — SSN","en":"Other tax filer — SSN"}]}]'::jsonb, 60)
on conflict (id) do update set
  es         = excluded.es,
  en         = excluded.en,
  icon       = excluded.icon,
  sections   = excluded.sections,
  sort_order = excluded.sort_order,
  updated_at = now();


-- =====================================================================
-- PASO 4 de 4 ─ Cuenta principal como super_admin
--
-- Desde el SQL Editor `auth.uid()` es null, así que el trigger
-- guard_role_change deja pasar este cambio: esa es su vía de arranque.
-- Cambia el correo si quieres promover otra cuenta.
-- =====================================================================

update public.profiles p
   set role = 'super_admin'
  from auth.users u
 where u.id = p.id
   and lower(u.email) = lower('mecg1994@gmail.com');


-- ─── Comprobación final ──────────────────────────────────────────────
-- Debe salir UNA fila con role = super_admin. Si sale
-- "NO SE ENCONTRO LA CUENTA", el correo no existe en auth.users: mira
-- Authentication → Users en Supabase y vuelve a correr sólo el UPDATE
-- de arriba con el correo correcto.
select
  case
    when not exists (
      select 1 from public.profiles p join auth.users u on u.id = p.id
       where lower(u.email) = lower('mecg1994@gmail.com')
    ) then '⚠️  NO SE ENCONTRO LA CUENTA mecg1994@gmail.com'
    when exists (select 1 from public.profiles where role = 'super_admin')
      then '✅ Listo: ya hay super_admin'
    else '⚠️  La cuenta existe pero no quedó como super_admin'
  end as resultado;

select u.email, p.role, p.is_active
  from public.profiles p
  join auth.users u on u.id = p.id
 where p.role in ('admin', 'super_admin')
 order by p.role desc, u.email;
