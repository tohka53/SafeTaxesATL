-- =====================================================================
-- Cobros y avisos de cobro
--
-- Autor: Miguel Eduardo Cabrera Girón
-- Fecha: 2026-12-23
--
-- Correr en el SQL Editor de Supabase DESPUÉS de schema.sql y
-- migration-admin-modules.sql. Es idempotente: se puede volver a correr sin
-- perder datos.
--
--   billing_charges → lo que el despacho le cobra a cada cliente. Guarda una
--                     copia del nombre, correo y teléfono, así que sirve para
--                     clientes con cuenta y sin cuenta. client_id es el perfil
--                     del cliente, si tiene cuenta: con él sus cobros salen en
--                     su expediente. Al correr el script, los cobros que no lo
--                     tienen se enlazan por correo. Un cobro no se borra: se
--                     anula (status = 'void').
--   billing_notices → bitácora de avisos enviados por correo o SMS.
--
-- Permisos: sólo el personal (is_staff) ve y edita los cobros. La bitácora es
-- de sólo lectura desde la app; quien escribe en ella es la Edge Function
-- send-billing-notice, con la llave secreta.
-- =====================================================================

create table if not exists public.billing_charges (
  id            uuid primary key default gen_random_uuid(),
  client_id     uuid references public.profiles(id) on delete set null,
  client_name   text not null check (length(trim(client_name)) > 0),
  client_email  text,
  client_phone  text,
  lang          text not null default 'es' check (lang in ('es', 'en')),
  concept       text not null check (length(trim(concept)) > 0),
  amount        numeric(10,2) not null check (amount > 0),
  due_date      date not null,
  note          text,
  status        text not null default 'pending' check (status in ('pending', 'paid', 'void')),
  paid_at       timestamptz,
  created_by    uuid default auth.uid() references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint billing_charges_contact check (client_email is not null or client_phone is not null),
  constraint billing_charges_paid_at check ((status = 'paid') = (paid_at is not null))
);

alter table public.billing_charges
  add column if not exists client_id uuid references public.profiles(id) on delete set null;

create index if not exists idx_billing_charges_due on public.billing_charges(status, due_date);
create index if not exists idx_billing_charges_client on public.billing_charges(client_id);

update public.billing_charges c
   set client_id = p.id
  from public.profiles p
 where c.client_id is null
   and p.role = 'client'
   and lower(p.email) = lower(c.client_email);

drop trigger if exists trg_billing_charges_updated on public.billing_charges;
create trigger trg_billing_charges_updated before update on public.billing_charges
  for each row execute function public.set_updated_at();

create table if not exists public.billing_notices (
  id           uuid primary key default gen_random_uuid(),
  charge_id    uuid not null references public.billing_charges(id) on delete cascade,
  channel      text not null check (channel in ('email', 'sms')),
  kind         text not null check (kind in ('upcoming', 'due_today', 'overdue')),
  recipient    text not null,
  status       text not null check (status in ('sent', 'failed')),
  provider_id  text unique,
  error        text,
  sent_by      uuid references auth.users(id) on delete set null,
  created_at   timestamptz not null default now()
);

create index if not exists idx_billing_notices_charge on public.billing_notices(charge_id, created_at desc);

alter table public.billing_charges enable row level security;
alter table public.billing_notices enable row level security;

drop policy if exists billing_charges_select_staff on public.billing_charges;
create policy billing_charges_select_staff on public.billing_charges
  for select to authenticated using (public.is_staff());

drop policy if exists billing_charges_insert_staff on public.billing_charges;
create policy billing_charges_insert_staff on public.billing_charges
  for insert to authenticated with check (public.is_staff());

drop policy if exists billing_charges_update_staff on public.billing_charges;
create policy billing_charges_update_staff on public.billing_charges
  for update to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists billing_notices_select_staff on public.billing_notices;
create policy billing_notices_select_staff on public.billing_notices
  for select to authenticated using (public.is_staff());

revoke all on public.billing_charges, public.billing_notices from anon, authenticated;
grant select, insert, update on public.billing_charges to authenticated;
grant select on public.billing_notices to authenticated;
grant select on public.billing_charges to service_role;
grant select, insert on public.billing_notices to service_role;

select
  case when count(*) = 4 then '✅ Cobros y bitácora de avisos listos'
       else '⚠️  Faltan políticas: ' || (4 - count(*))::text end as resultado
  from pg_policies
 where schemaname = 'public' and tablename in ('billing_charges', 'billing_notices');
