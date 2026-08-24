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
