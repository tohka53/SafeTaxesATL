// =====================================================================
//  Supabase Edge Function: send-billing-notice
//
//  Autor: Miguel Eduardo Cabrera Girón
//  Fecha: 2026-12-23
//
//  Avisa a un cliente de un cobro pendiente (tabla billing_charges) por correo
//  y, cuando se configure, por mensaje de texto. El navegador sólo manda el id
//  del cobro: destinatario, monto y texto se leen de la base, así que la
//  función no sirve para mandar correos arbitrarios.
//
//  Quién puede llamarla: personal activo (preparer, admin, super_admin).
//
//  Body:
//    { "action": "preview", "charge_id": "<uuid>" }
//    { "action": "send", "charge_id": "<uuid>", "channels": ["email"],
//      "request_id": "<uuid>" }
//
//  `preview` devuelve el mensaje armado, sin enviarlo, y el `request_id` de ese
//  intento. `send` lo recibe de vuelta, envía y deja constancia en
//  billing_notices: si el mismo intento se repite, Resend no vuelve a mandar el
//  correo.
//
//  El tono depende del vencimiento, según la fecha de hoy en la zona horaria
//  del despacho: por vencer, vence hoy o vencido.
//
//  Modo de prueba: mientras RESEND_API_KEY no tenga una llave válida (re_...),
//  el correo sale por FormSubmit, el mismo servicio que usa el sitio para los
//  formularios, y le llega a quien lo envía, nunca al cliente. En la bitácora
//  esos envíos llevan provider_id = 'test/<request_id>'. Al cargar la llave de
//  Resend los avisos pasan solos a salirle al cliente.
//
//  Desplegar:
//    supabase functions deploy send-billing-notice
//
//  Secrets del correo (Resend):
//    RESEND_API_KEY
//    MAIL_FROM            "Nombre <avisos@dominio-verificado>"
//    SITE_URL             opcional; sitio con el que se identifica la prueba
//
//  Secrets del SMS (Twilio). Mientras falte alguno, el canal queda apagado:
//    TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM
// =====================================================================
import { createClient } from 'npm:@supabase/supabase-js@2';
import { corsHeaders } from 'npm:@supabase/supabase-js@2/cors';

type Lang = 'es' | 'en';
type Channel = 'email' | 'sms';
type Kind = 'upcoming' | 'due_today' | 'overdue';

interface Charge {
  id: string;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  lang: Lang;
  concept: string;
  amount: number;
  due_date: string;
  note: string | null;
  status: 'pending' | 'paid' | 'void';
}

interface Office {
  name: string;
  shortName: string;
  address: string;
  phone: string;
  phoneHref: string;
  email: string;
  timeZone: string;
}

interface Message {
  email: { to: string; subject: string; html: string; text: string } | null;
  sms: { to: string; body: string } | null;
}

interface Delivery {
  status: 'sent' | 'failed';
  providerId: string | null;
  error: string | null;
}

interface Copy {
  subject: Record<Kind, string>;
  heading: Record<Kind, string>;
  intro: Record<Kind, (name: string, date: string) => string>;
  sms: Record<Kind, (date: string) => string>;
  concept: string;
  amount: string;
  dueDate: string;
  note: string;
  contact: (phone: string, address: string) => string;
  alreadyPaid: string;
}

const STAFF_ROLES = ['preparer', 'admin', 'super_admin'];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROVIDER_TIMEOUT_MS = 15000;

const RESEND_API_KEY = Deno.env.get('RESEND_API_KEY') ?? '';
const TEST_MODE = !RESEND_API_KEY.startsWith('re_');
const SITE_URL = Deno.env.get('SITE_URL') || 'https://safetaxesatl.vercel.app';
const MAIL_FROM = Deno.env.get('MAIL_FROM') ?? '';
const TWILIO_ACCOUNT_SID = Deno.env.get('TWILIO_ACCOUNT_SID') ?? '';
const TWILIO_AUTH_TOKEN = Deno.env.get('TWILIO_AUTH_TOKEN') ?? '';
const TWILIO_FROM = Deno.env.get('TWILIO_FROM') ?? '';

const AVAILABLE: Record<Channel, boolean> = {
  email: true,
  sms: !!(TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && TWILIO_FROM)
};

const COPY: Record<Lang, Copy> = {
  es: {
    subject: {
      upcoming: 'Aviso de pago',
      due_today: 'Su pago vence hoy',
      overdue: 'Pago vencido'
    },
    heading: {
      upcoming: 'Tiene un pago pendiente',
      due_today: 'Su pago vence hoy',
      overdue: 'Su pago está vencido'
    },
    intro: {
      upcoming: (name, date) =>
        `Hola, ${name}: le recordamos que tiene un pago pendiente con nosotros. La fecha límite es el ${date}.`,
      due_today: (name, date) =>
        `Hola, ${name}: hoy, ${date}, es la fecha límite de este pago.`,
      overdue: (name, date) =>
        `Hola, ${name}: este pago venció el ${date} y todavía aparece pendiente en nuestro sistema.`
    },
    sms: {
      upcoming: (date) => `vence el ${date}`,
      due_today: () => 'vence hoy',
      overdue: (date) => `venció el ${date}`
    },
    concept: 'Concepto',
    amount: 'Monto',
    dueDate: 'Fecha límite',
    note: 'Mensaje de la oficina',
    contact: (phone, address) =>
      `Para pagar, o si tiene alguna duda, llámenos al ${phone}, responda este correo o visítenos en ${address}.`,
    alreadyPaid: 'Si ya hizo este pago, puede ignorar este aviso.'
  },
  en: {
    subject: {
      upcoming: 'Payment notice',
      due_today: 'Your payment is due today',
      overdue: 'Past due payment'
    },
    heading: {
      upcoming: 'You have a pending payment',
      due_today: 'Your payment is due today',
      overdue: 'Your payment is past due'
    },
    intro: {
      upcoming: (name, date) =>
        `Hello ${name}, this is a reminder that you have a pending payment with us. It is due on ${date}.`,
      due_today: (name, date) =>
        `Hello ${name}, today, ${date}, is the due date for this payment.`,
      overdue: (name, date) =>
        `Hello ${name}, this payment was due on ${date} and still shows as pending in our records.`
    },
    sms: {
      upcoming: (date) => `is due ${date}`,
      due_today: () => 'is due today',
      overdue: (date) => `was due ${date}`
    },
    concept: 'Description',
    amount: 'Amount',
    dueDate: 'Due date',
    note: 'Message from our office',
    contact: (phone, address) =>
      `To pay, or if you have any questions, call us at ${phone}, reply to this email or visit us at ${address}.`,
    alreadyPaid: 'If you have already paid, please disregard this notice.'
  }
};

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

function fail(status: number, code: string, message = code): Response {
  return json({ code, message }, status);
}

function projectKey(dictionary: string, legacy: string): string {
  const keys = JSON.parse(Deno.env.get(dictionary) || '{}') as Record<string, string>;
  return keys['default'] ?? Object.values(keys)[0] ?? Deno.env.get(legacy) ?? '';
}

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  };
  return value.replace(/[&<>"']/g, (c) => entities[c]);
}

function oneLine(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

function toE164(phone: string | null): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  if (digits.length === 10) {
    return `+1${digits}`;
  }
  return digits.length === 11 && digits.startsWith('1') ? `+${digits}` : null;
}

function money(amount: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(amount);
}

function formatDay(day: string, lang: Lang, dateStyle: 'long' | 'medium'): string {
  return new Intl.DateTimeFormat(lang === 'es' ? 'es-US' : 'en-US', {
    dateStyle,
    timeZone: 'UTC'
  }).format(new Date(`${day}T00:00:00Z`));
}

function todayIn(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function kindOf(dueDate: string, timeZone: string): Kind {
  const today = todayIn(timeZone);
  if (dueDate === today) {
    return 'due_today';
  }
  return dueDate < today ? 'overdue' : 'upcoming';
}

function officeFrom(row: Record<string, unknown> | null): Office {
  const text = (key: string, fallback = '') => String(row?.[key] ?? '') || fallback;
  const name = text('brand_name', Deno.env.get('BRAND_NAME') ?? 'Tax CRM');
  return {
    name,
    shortName: text('brand_short_name', name),
    address: [text('address_line1'), text('address_line2')].filter(Boolean).join(', '),
    phone: text('phone'),
    phoneHref: text('phone_href'),
    email: text('email'),
    timeZone: text('chat_timezone', 'America/New_York')
  };
}

function renderHtml(charge: Charge, office: Office, kind: Kind): string {
  const copy = COPY[charge.lang];
  const accent = { upcoming: '#1a86d9', due_today: '#d97706', overdue: '#dc2626' }[kind];
  const intro = escapeHtml(copy.intro[kind](oneLine(charge.client_name), formatDay(charge.due_date, charge.lang, 'long')));
  const contact = escapeHtml(copy.contact(office.phone, office.address)).replace(
    escapeHtml(office.phone),
    (phone) => `<a href="tel:${escapeHtml(office.phoneHref)}" style="color:#166bb0;white-space:nowrap">${phone}</a>`
  );
  const label = 'padding:10px 0;border-top:1px solid #e5e7eb;font-size:14px;color:#6b7280;vertical-align:top;width:38%';
  const value = 'padding:10px 0;border-top:1px solid #e5e7eb;font-size:15px;color:#111827;font-weight:bold;text-align:right';
  const row = (name: string, content: string) =>
    `<tr><td style="${label}">${escapeHtml(name)}</td><td style="${value}">${escapeHtml(content)}</td></tr>`;
  const note = charge.note?.trim()
    ? `<tr><td style="padding:8px 32px 0">
        <div style="padding:12px 16px;background:#eff8fe;border-radius:8px;font-size:14px;line-height:1.6;color:#184c78">
          <strong>${escapeHtml(copy.note)}</strong><br>${escapeHtml(charge.note.trim()).replace(/\r?\n/g, '<br>')}
        </div>
      </td></tr>`
    : '';

  return `<!doctype html>
<html lang="${charge.lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(copy.heading[kind])}</title>
</head>
<body style="margin:0;padding:0;background:#f3f4f6">
  <div style="display:none;max-height:0;overflow:hidden">${escapeHtml(oneLine(charge.concept))} · ${money(charge.amount)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f4f6">
    <tr><td align="center" style="padding:24px 12px">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border-top:4px solid ${accent};font-family:Arial,Helvetica,sans-serif">
        <tr><td style="padding:24px 32px 0;font-size:14px;font-weight:bold;color:#184c78">${escapeHtml(office.name)}</td></tr>
        <tr><td style="padding:16px 32px 0">
          <h1 style="margin:0;font-size:24px;line-height:1.3;color:#111827">${escapeHtml(copy.heading[kind])}</h1>
          <p style="margin:12px 0 0;font-size:15px;line-height:1.6;color:#374151">${intro}</p>
        </td></tr>
        <tr><td style="padding:20px 32px 8px">
          <p style="margin:0 0 12px;font-size:32px;line-height:1.2;font-weight:bold;color:${accent}">${money(charge.amount)}</p>
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-bottom:1px solid #e5e7eb">
            ${row(copy.concept, oneLine(charge.concept))}
            ${row(copy.dueDate, formatDay(charge.due_date, charge.lang, 'long'))}
          </table>
        </td></tr>
        ${note}
        <tr><td style="padding:16px 32px 28px;font-size:14px;line-height:1.6;color:#374151">
          <p style="margin:0">${contact}</p>
          <p style="margin:12px 0 0;color:#6b7280">${escapeHtml(copy.alreadyPaid)}</p>
        </td></tr>
      </table>
      <p style="margin:16px 0 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.6;color:#6b7280">${escapeHtml(office.name)}<br>${escapeHtml(office.address)}</p>
    </td></tr>
  </table>
</body>
</html>`;
}

function renderText(charge: Charge, office: Office, kind: Kind): string {
  const copy = COPY[charge.lang];
  const note = charge.note?.trim();
  return [
    copy.intro[kind](oneLine(charge.client_name), formatDay(charge.due_date, charge.lang, 'long')),
    [
      `${copy.concept}: ${oneLine(charge.concept)}`,
      `${copy.amount}: ${money(charge.amount)}`,
      `${copy.dueDate}: ${formatDay(charge.due_date, charge.lang, 'long')}`
    ].join('\n'),
    note ? `${copy.note}:\n${note}` : '',
    copy.contact(office.phone, office.address),
    copy.alreadyPaid,
    `${office.name}\n${office.address}`
  ].filter(Boolean).join('\n\n');
}

function compose(charge: Charge, office: Office, kind: Kind): Message {
  const copy = COPY[charge.lang];
  const phone = toE164(charge.client_phone);
  const concept = oneLine(charge.concept);
  const due = copy.sms[kind](formatDay(charge.due_date, charge.lang, 'medium'));
  return {
    email: charge.client_email
      ? {
          to: charge.client_email,
          subject: `${copy.subject[kind]}: ${concept} — ${money(charge.amount)}`,
          html: renderHtml(charge, office, kind),
          text: renderText(charge, office, kind)
        }
      : null,
    sms: phone
      ? {
          to: phone,
          body: charge.lang === 'es'
            ? `${office.shortName}: su pago de ${money(charge.amount)} (${concept}) ${due}. Info: ${office.phone}. STOP para no recibir más.`
            : `${office.shortName}: your ${money(charge.amount)} payment (${concept}) ${due}. Info: ${office.phone}. Reply STOP to opt out.`
        }
      : null
  };
}

async function callProvider(url: string, init: RequestInit): Promise<Delivery> {
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS) });
    const body = await res.json().catch(() => ({})) as Record<string, unknown>;
    if (!res.ok || body.success === 'false') {
      return { status: 'failed', providerId: null, error: String(body.message ?? `HTTP ${res.status}`) };
    }
    return { status: 'sent', providerId: String(body.id ?? body.sid ?? '') || null, error: null };
  } catch (e) {
    return { status: 'failed', providerId: null, error: e instanceof Error ? e.message : String(e) };
  }
}

function sendEmail(message: NonNullable<Message['email']>, office: Office, idempotencyKey: string): Promise<Delivery> {
  return callProvider('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey
    },
    body: JSON.stringify({
      from: MAIL_FROM || `${office.name} <onboarding@resend.dev>`,
      to: [message.to],
      ...(office.email ? { reply_to: office.email } : {}),
      subject: message.subject,
      html: message.html,
      text: message.text
    })
  });
}

async function sendTestEmail(
  message: NonNullable<Message['email']>,
  inbox: string,
  requestId: string
): Promise<Delivery> {
  const delivery = await callProvider(`https://formsubmit.co/ajax/${encodeURIComponent(inbox)}`, {
    method: 'POST',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Origin: SITE_URL,
      Referer: `${SITE_URL}/`
    },
    body: JSON.stringify({
      _subject: `[PRUEBA] ${message.subject}`,
      _template: 'box',
      _captcha: 'false',
      Para: message.to,
      Aviso: message.text
    })
  });
  if (/activation/i.test(delivery.error ?? '')) {
    return { ...delivery, error: 'test_activation' };
  }
  return delivery.status === 'sent' ? { ...delivery, providerId: `test/${requestId}` } : delivery;
}

function sendSms(message: NonNullable<Message['sms']>): Promise<Delivery> {
  return callProvider(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)}` },
    body: new URLSearchParams({ To: message.to, From: TWILIO_FROM, Body: message.body })
  });
}

async function handle(req: Request): Promise<Response> {
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  if (!token) {
    return fail(401, 'unauthorized');
  }

  const url = Deno.env.get('SUPABASE_URL') ?? '';
  const caller = createClient(url, projectKey('SUPABASE_PUBLISHABLE_KEYS', 'SUPABASE_ANON_KEY'), {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: auth, error: authError } = await caller.auth.getUser(token);
  if (authError || !auth.user) {
    return fail(401, 'unauthorized');
  }
  const { data: profile } = await caller
    .from('profiles')
    .select('role, is_active')
    .eq('id', auth.user.id)
    .maybeSingle();
  if (!profile || profile.is_active === false || !STAFF_ROLES.includes(profile.role)) {
    return fail(403, 'forbidden');
  }

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const action = body?.action;
  const chargeId = String(body?.charge_id ?? '');
  if ((action !== 'preview' && action !== 'send') || !UUID.test(chargeId)) {
    return fail(400, 'bad_request');
  }

  const [chargeRes, officeRes] = await Promise.all([
    caller.from('billing_charges').select('*').eq('id', chargeId).maybeSingle(),
    caller.from('site_settings').select('*').eq('id', 1).maybeSingle()
  ]);
  if (chargeRes.error) {
    return fail(500, 'db_error', chargeRes.error.message);
  }
  if (!chargeRes.data) {
    return fail(404, 'charge_not_found');
  }
  const charge = chargeRes.data as Charge;
  if (charge.status !== 'pending') {
    return fail(409, 'charge_closed');
  }

  const testInbox = TEST_MODE ? auth.user.email ?? null : null;
  const office = officeFrom(officeRes.data);
  const kind = kindOf(charge.due_date, office.timeZone);
  const message = compose(charge, office, kind);

  if (action === 'preview') {
    return json({
      request_id: crypto.randomUUID(),
      kind,
      available: AVAILABLE,
      test_inbox: testInbox,
      ...message
    });
  }

  const requestId = String(body?.request_id ?? '');
  const channels = Array.isArray(body?.channels)
    ? (['email', 'sms'] as Channel[]).filter((c) => (body.channels as unknown[]).includes(c))
    : [];
  if (!UUID.test(requestId) || !channels.length) {
    return fail(400, 'bad_request');
  }
  if (channels.some((c) => !AVAILABLE[c] || !message[c])) {
    return fail(409, 'channel_unavailable');
  }

  const log = createClient(url, projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const deliver = (channel: Channel): Promise<Delivery> => {
    if (channel === 'sms') {
      return sendSms(message.sms!);
    }
    return testInbox
      ? sendTestEmail(message.email!, testInbox, requestId)
      : sendEmail(message.email!, office, `billing-notice/${charge.id}/${requestId}`);
  };

  const results = await Promise.all(channels.map(async (channel) => {
    const delivery = await deliver(channel);
    const recipient = channel === 'email' && testInbox ? testInbox : message[channel]!.to;
    const { error } = await log.from('billing_notices').upsert(
      {
        charge_id: charge.id,
        channel,
        kind,
        recipient,
        status: delivery.status,
        provider_id: delivery.providerId,
        error: delivery.error,
        sent_by: auth.user.id
      },
      { onConflict: 'provider_id', ignoreDuplicates: true }
    );
    if (error) {
      console.error('billing_notices', error.message);
    }
    return { channel, recipient, status: delivery.status, error: delivery.error, logged: !error };
  }));

  return json({ kind, results });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return fail(405, 'method_not_allowed');
  }
  try {
    return await handle(req);
  } catch (e) {
    console.error('send-billing-notice', e);
    return fail(500, 'internal_error');
  }
});
