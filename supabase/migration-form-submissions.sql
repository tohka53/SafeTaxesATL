-- =====================================================================
-- Registro de envíos de formularios
--
-- Correr en el SQL Editor de Supabase DESPUÉS de schema.sql.
-- Es idempotente: se puede volver a correr sin perder datos.
--
-- Qué resuelve: hasta ahora un formulario público entraba en `leads` sin
-- forma de saber QUIÉN lo mandó. Los campos `full_name` / `email` salen del
-- contenido del formulario y a menudo son de otra persona — en el alta de un
-- empleado son los del empleado, no los del contable que lo envía.
--
--   1. Columnas nuevas: user_id, submitted_name, submitted_email, form_slug
--   2. Insert endurecido: nadie puede firmar un envío con la cuenta de otro
--   3. El cliente puede leer sus propios envíos (antes: sólo el despacho)
-- =====================================================================


-- =====================================================================
-- 1. COLUMNAS
-- =====================================================================

alter table public.leads add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.leads add column if not exists submitted_name text;
alter table public.leads add column if not exists submitted_email text;
-- Enlace corto por el que entró: 'formsc', 'formispa'… null si usó /formulario/:type.
alter table public.leads add column if not exists form_slug text;

comment on column public.leads.user_id is
  'Cuenta que envió el formulario; null si iba sin sesión.';
comment on column public.leads.submitted_name is
  'Quién declara enviarlo. Obligatorio en el formulario público; puede diferir de full_name.';
comment on column public.leads.form_slug is
  'Enlace corto usado (formsc, formprode…). Sirve para ver qué canal trae envíos.';

create index if not exists idx_leads_user on public.leads (user_id) where user_id is not null;
create index if not exists idx_leads_form_type on public.leads (form_type, created_at desc);


-- =====================================================================
-- 2. INSERT PÚBLICO, PERO SIN SUPLANTAR A NADIE
--
-- La política anterior era `with check (true)`: cualquiera podía insertar
-- una fila con el user_id de otra persona y ensuciarle el historial. Ahora
-- el user_id tiene que ser null (envío anónimo) o el de quien está enviando.
-- =====================================================================

drop policy if exists leads_insert_public on public.leads;
create policy leads_insert_public on public.leads
  for insert to anon, authenticated
  with check (user_id is null or user_id = auth.uid());


-- =====================================================================
-- 3. LECTURA
--
-- El despacho lo ve todo (política de siempre). El cliente ve únicamente
-- las filas firmadas con su cuenta: son sus propios datos — su SSN, su
-- cuenta bancaria — así que no hay nada que ocultarle de su propia fila.
-- =====================================================================

drop policy if exists leads_select_staff on public.leads;
create policy leads_select_staff on public.leads
  for select using (public.is_staff());

drop policy if exists leads_select_own on public.leads;
create policy leads_select_own on public.leads
  for select to authenticated
  using (user_id is not null and user_id = auth.uid());

-- Ojo: el cliente NO recibe update. Un envío es un registro de lo que mandó
-- ese día; si se equivocó, manda otro. Sólo el despacho cambia el `status`.


-- =====================================================================
-- 4. COMPROBACIÓN
-- =====================================================================

select
  case when count(*) = 4 then '✅ Columnas de envío listas'
       else '⚠️  Faltan columnas: ' || (4 - count(*))::text end as resultado
  from information_schema.columns
 where table_schema = 'public' and table_name = 'leads'
   and column_name in ('user_id', 'submitted_name', 'submitted_email', 'form_slug');

select policyname, cmd
  from pg_policies
 where schemaname = 'public' and tablename = 'leads'
 order by cmd, policyname;
