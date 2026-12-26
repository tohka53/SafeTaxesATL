/**
 * Cobros del despacho y los avisos que se mandan al cliente.
 *
 * Autor: Miguel Eduardo Cabrera Girón
 * Fecha: 2026-12-23
 *
 * Tablas billing_charges y billing_notices (supabase/migration-billing.sql).
 * Que un cobro esté por vencer, venza hoy o esté vencido no se guarda: sale de
 * comparar due_date con la fecha de hoy en la zona horaria del despacho, igual
 * que en la Edge Function send-billing-notice.
 *
 * Mientras no hay proveedor de correo, los avisos son de prueba: le llegan a
 * quien los envía (test_inbox) y quedan con provider_id = 'test/...'.
 */
export type BillingLang = 'es' | 'en';
export type ChargeStatus = 'pending' | 'paid' | 'void';
export type NoticeChannel = 'email' | 'sms';
export type NoticeKind = 'upcoming' | 'due_today' | 'overdue';
export type NoticeStatus = 'sent' | 'failed';
export type ChargeState = NoticeKind | 'paid' | 'void';

export interface BillingNotice {
  id: string;
  channel: NoticeChannel;
  kind: NoticeKind;
  recipient: string;
  status: NoticeStatus;
  provider_id: string | null;
  error: string | null;
  created_at: string;
}

export interface BillingCharge {
  id: string;
  client_id: string | null;
  client_name: string;
  client_email: string | null;
  client_phone: string | null;
  lang: BillingLang;
  concept: string;
  amount: number;
  due_date: string;
  note: string | null;
  status: ChargeStatus;
  paid_at: string | null;
  created_at: string;
  notices: BillingNotice[];
}

/** A quién se le cobra. `id` es su perfil; null si no tiene cuenta. */
export interface BillingClient {
  id: string | null;
  name: string;
  email: string;
  phone: string;
}

export interface ChargeTerms {
  lang: BillingLang;
  concept: string;
  amount: number | null;
  due_date: string;
  note: string;
  /** Día en que pagó, si el cobro se registra ya pagado. */
  paid_on: string | null;
}

/** Un cobro con lo que la lista y el diálogo de avisos muestran de él. */
export interface ChargeRow {
  charge: BillingCharge;
  state: ChargeState;
  due: string;
  dueKey: string;
  days: number;
  paidOn: string;
  lastNotice: BillingNotice | null;
  lastNoticeKey: string;
  lastNoticeAt: string;
  sentCount: number;
}

export interface NoticePreview {
  request_id: string;
  kind: NoticeKind;
  available: Record<NoticeChannel, boolean>;
  test_inbox: string | null;
  email: { to: string; subject: string; html: string; text: string } | null;
  sms: { to: string; body: string } | null;
}

export interface NoticeResult {
  channel: NoticeChannel;
  recipient: string;
  status: NoticeStatus;
  error: string | null;
  logged: boolean;
}

export function clientLabel(client: BillingClient): string {
  return `${client.name} · ${client.email || client.phone}`;
}

export function isTestNotice(notice: BillingNotice): boolean {
  return !!notice.provider_id?.startsWith('test/');
}

export function officeToday(timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function daysUntil(day: string, today: string): number {
  return Math.round((Date.parse(day) - Date.parse(today)) / 86400000);
}

export function chargeState(charge: BillingCharge, today: string): ChargeState {
  if (charge.status !== 'pending') {
    return charge.status;
  }
  if (charge.due_date === today) {
    return 'due_today';
  }
  return charge.due_date < today ? 'overdue' : 'upcoming';
}
