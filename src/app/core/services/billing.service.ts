import { Injectable } from '@angular/core';

import { SupabaseService } from './supabase.service';
import {
  BillingCharge,
  BillingClient,
  ChargeStatus,
  ChargeTerms,
  clientLabel,
  NoticeChannel,
  NoticePreview,
  NoticeResult
} from '@core/models/billing.model';
import { UserRole } from '@core/models/user-role.enum';

export const CLOSED_CHARGES_LIMIT = 500;

const NOTICE_FUNCTION = 'send-billing-notice';
const NOTICE_TIMEOUT_MS = 25000;
const IDS_PER_REQUEST = 100;
const CHARGE_COLUMNS =
  '*, notices:billing_notices(id, channel, kind, recipient, status, provider_id, error, created_at)';

export class BillingNoticeError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

/** La base no tiene las tablas de cobros, o le falta alguna columna. */
export function needsBillingMigration(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code ?? '';
  return ['PGRST204', 'PGRST205', '42P01', '42703'].includes(code);
}

/**
 * Cobros y avisos de cobro.
 *
 * Autor: Miguel Eduardo Cabrera Girón
 * Fecha: 2026-12-23
 *
 * Los cobros se leen y escriben directo contra la tabla (RLS: sólo personal).
 * list() trae todos los pendientes, por fecha límite, y después los últimos
 * CLOSED_CHARGES_LIMIT pagados o anulados: PostgREST corta en 1000 filas y sin
 * esa separación los cobros viejos ya cerrados desplazarían a los pendientes.
 *
 * Un cobro ya pagado se guarda con la fecha de pago también como fecha límite.
 * paid_at lleva las 17:00 UTC, que en todo Estados Unidos es ese mismo día.
 *
 * Los avisos salen por la Edge Function send-billing-notice, que es la que
 * tiene la llave del proveedor de correo. Sus fallos llegan como
 * BillingNoticeError con un `code`; 'unreachable' cubre tanto la función sin
 * desplegar como la falta de conexión, que el navegador no distingue.
 */
@Injectable({ providedIn: 'root' })
export class BillingService {
  private readonly table = 'billing_charges';

  constructor(private readonly sb: SupabaseService) {}

  /** Todos los cobros o, con `clientId`, sólo los de ese cliente. */
  async list(clientId?: string): Promise<BillingCharge[]> {
    const charges = () => {
      const query = this.sb.client
        .from(this.table)
        .select(CHARGE_COLUMNS)
        .order('created_at', { referencedTable: 'notices', ascending: false });
      return clientId ? query.eq('client_id', clientId) : query;
    };
    const [open, closed] = await Promise.all([
      charges().eq('status', 'pending').order('due_date', { ascending: true }),
      charges()
        .neq('status', 'pending')
        .order('updated_at', { ascending: false })
        .limit(CLOSED_CHARGES_LIMIT)
    ]);
    const error = open.error ?? closed.error;
    if (error) {
      throw error;
    }
    return [...(open.data ?? []), ...(closed.data ?? [])] as BillingCharge[];
  }

  /** Clientes con cuenta y, si no están entre ellos, los contactos sin cuenta. */
  async listClients(): Promise<BillingClient[]> {
    const [profiles, contacts] = await Promise.all([
      this.sb.client
        .from('profiles')
        .select('id, full_name, email, phone')
        .eq('role', UserRole.Client),
      this.sb.client
        .from('crm_contacts')
        .select('full_name, email, phone')
        .is('linked_profile_id', null)
    ]);
    const error = profiles.error ?? contacts.error;
    if (error) {
      throw error;
    }
    const clients = new Map<string, BillingClient>();
    const add = (id: string | null, row: Record<string, string | null>) => {
      const client = {
        id,
        name: (row['full_name'] ?? '').trim(),
        email: (row['email'] ?? '').trim(),
        phone: (row['phone'] ?? '').trim()
      };
      const key = clientLabel(client).toLowerCase();
      if (client.name && (client.email || client.phone) && !clients.has(key)) {
        clients.set(key, client);
      }
    };
    (profiles.data ?? []).forEach((row) => add(row.id, row));
    (contacts.data ?? []).forEach((row) => add(null, row));
    return [...clients.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  /** El mismo cobro para uno o varios clientes. */
  async create(clients: BillingClient[], terms: ChargeTerms): Promise<BillingCharge[]> {
    const payment = terms.paid_on
      ? { status: 'paid', paid_at: `${terms.paid_on}T17:00:00Z` }
      : {};
    const { data, error } = await this.sb.client
      .from(this.table)
      .insert(clients.map((client) => ({ ...this.toRow(client, terms), ...payment })))
      .select(CHARGE_COLUMNS);
    if (error) {
      throw error;
    }
    return data as BillingCharge[];
  }

  async update(id: string, client: BillingClient, terms: ChargeTerms): Promise<BillingCharge> {
    const { data, error } = await this.sb.client
      .from(this.table)
      .update(this.toRow(client, terms))
      .eq('id', id)
      .select(CHARGE_COLUMNS)
      .single();
    if (error) {
      throw error;
    }
    return data as BillingCharge;
  }

  async setStatus(ids: string[], status: ChargeStatus): Promise<void> {
    const change = { status, paid_at: status === 'paid' ? new Date().toISOString() : null };
    for (let i = 0; i < ids.length; i += IDS_PER_REQUEST) {
      const { error } = await this.sb.client
        .from(this.table)
        .update(change)
        .in('id', ids.slice(i, i + IDS_PER_REQUEST));
      if (error) {
        throw error;
      }
    }
  }

  previewNotice(chargeId: string): Promise<NoticePreview> {
    return this.invoke<NoticePreview>({ action: 'preview', charge_id: chargeId });
  }

  async sendNotice(
    chargeId: string,
    channels: NoticeChannel[],
    requestId: string
  ): Promise<NoticeResult[]> {
    const { results } = await this.invoke<{ results: NoticeResult[] }>({
      action: 'send',
      charge_id: chargeId,
      channels,
      request_id: requestId
    });
    return results;
  }

  private toRow(client: BillingClient, terms: ChargeTerms) {
    return {
      client_id: client.id,
      client_name: client.name.trim(),
      client_email: client.email.trim() || null,
      client_phone: client.phone.trim() || null,
      lang: terms.lang,
      concept: terms.concept.trim(),
      amount: terms.amount,
      due_date: terms.paid_on ?? terms.due_date,
      note: terms.note.trim() || null
    };
  }

  private async invoke<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.client.functions.invoke<T>(NOTICE_FUNCTION, {
      body,
      timeout: NOTICE_TIMEOUT_MS
    });
    if (error) {
      throw new BillingNoticeError(await this.errorCode(error));
    }
    return data as T;
  }

  private async errorCode(error: { name?: string; context?: unknown }): Promise<string> {
    if (!(error.context instanceof Response)) {
      return 'unreachable';
    }
    const body = await error.context.json().catch(() => null);
    const code = String(body?.code ?? 'generic');
    return code === 'NOT_FOUND' ? 'unreachable' : code;
  }
}
