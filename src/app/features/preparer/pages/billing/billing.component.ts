import { Component, Input, OnInit, ViewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';

import {
  BillingService,
  CLOSED_CHARGES_LIMIT,
  needsBillingMigration
} from '@core/services/billing.service';
import { SettingsService } from '@core/services/settings.service';
import {
  BillingCharge,
  BillingClient,
  BillingNotice,
  ChargeRow,
  chargeState,
  ChargeState,
  ChargeStatus,
  daysUntil,
  isTestNotice,
  officeToday
} from '@core/models/billing.model';
import { Profile } from '@core/models/profile.model';
import { SavedCharges } from './charge-form/charge-form.component';
import { NoticeDialogComponent, NoticeOutcome } from './notice-dialog/notice-dialog.component';

type Filter = 'open' | 'unnotified' | 'overdue' | 'paid' | 'void' | 'all';

/**
 * Cobros del despacho (personal).
 *
 * Autor: Miguel Eduardo Cabrera Girón
 * Fecha: 2026-12-25
 *
 * Registra lo que debe cada cliente y le manda el aviso. En el módulo de Cobros
 * se ven todos, con búsqueda, filtros y selección para avisar a varios a la
 * vez. Con `client` es la sección de cobros dentro del perfil de ese cliente:
 * sólo los suyos y sin selección.
 *
 * En modo de prueba el aviso le llega a quien lo envía y no cuenta como cliente
 * avisado.
 */
@Component({
  selector: 'app-preparer-billing',
  templateUrl: './billing.component.html'
})
export class BillingComponent implements OnInit {
  @Input() client: Profile | null = null;

  @ViewChild(NoticeDialogComponent, { static: true })
  private readonly notices!: NoticeDialogComponent;

  readonly filters: Filter[] = ['open', 'unnotified', 'overdue', 'paid', 'void', 'all'];
  readonly closedLimit = CLOSED_CHARGES_LIMIT;
  readonly selected = new Set<string>();

  loading = true;
  busy = false;
  error = '';
  saved: { key: string; n: number } | null = null;
  sent: NoticeOutcome | null = null;

  owner: BillingClient | null = null;
  directory: BillingClient[] = [];
  rows: ChargeRow[] = [];
  totals = { open: 0, openCount: 0, overdue: 0, overdueCount: 0, unnotified: 0 };
  filter: Filter = 'open';
  q = '';

  form: { charge: BillingCharge | null } | null = null;

  private charges: BillingCharge[] = [];
  private allRows: ChargeRow[] = [];

  constructor(
    private readonly billing: BillingService,
    private readonly settings: SettingsService,
    private readonly translate: TranslateService
  ) {
    this.translate.onLangChange.pipe(takeUntilDestroyed()).subscribe(() => this.buildRows());
  }

  async ngOnInit(): Promise<void> {
    if (this.client) {
      const { id, full_name, email, phone } = this.client;
      this.owner = { id, name: full_name || email, email, phone: phone ?? '' };
      this.filter = 'all';
    }
    await this.reload();
    this.loading = false;
    if (!this.client) {
      try {
        this.directory = await this.billing.listClients();
      } catch (e) {
        console.warn('billing clients', e);
      }
    }
  }

  private async reload(): Promise<void> {
    try {
      this.charges = await this.billing.list(this.client?.id);
      this.buildRows();
    } catch (e) {
      this.showError(e);
    }
  }

  private buildRows(): void {
    const locale = this.translate.currentLang === 'es' ? 'es-US' : 'en-US';
    const timeZone = this.settings.biz.chatTimezone;
    const dueFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
    const dayFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone });
    const timeFormat = new Intl.DateTimeFormat(locale, {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone
    });
    const today = officeToday(timeZone);

    this.allRows = this.charges.map((charge) => {
      const state = chargeState(charge, today);
      const days = daysUntil(charge.due_date, today);
      const lastNotice = charge.notices[0] ?? null;
      return {
        charge,
        state,
        due: dueFormat.format(new Date(`${charge.due_date}T00:00:00Z`)),
        dueKey: this.dueKey(state, days),
        days: Math.abs(days),
        paidOn: charge.paid_at ? dayFormat.format(new Date(charge.paid_at)) : '',
        lastNotice,
        lastNoticeKey: this.lastNoticeKey(lastNotice),
        lastNoticeAt: lastNotice ? timeFormat.format(new Date(lastNotice.created_at)) : '',
        sentCount: charge.notices.filter((n) => n.status === 'sent' && !isTestNotice(n)).length
      };
    });

    const open = this.allRows.filter((r) => r.charge.status === 'pending');
    const overdue = open.filter((r) => r.state === 'overdue');
    this.totals = {
      open: this.sum(open),
      openCount: open.length,
      overdue: this.sum(overdue),
      overdueCount: overdue.length,
      unnotified: open.filter((r) => !r.sentCount).length
    };
    const pending = new Set(open.map((r) => r.charge.id));
    this.selected.forEach((id) => pending.has(id) || this.selected.delete(id));
    this.applyFilter();
  }

  private sum(rows: ChargeRow[]): number {
    return rows.reduce((total, r) => total + r.charge.amount, 0);
  }

  applyFilter(): void {
    const text = this.q.trim().toLowerCase();
    this.rows = this.allRows
      .filter((r) => this.matchesFilter(r))
      .filter(({ charge }) =>
        `${charge.client_name} ${charge.client_email ?? ''} ${charge.concept}`
          .toLowerCase()
          .includes(text)
      );
  }

  get closedCapped(): boolean {
    return (
      ['paid', 'void', 'all'].includes(this.filter) &&
      this.allRows.length - this.totals.openCount >= this.closedLimit
    );
  }

  private matchesFilter(row: ChargeRow): boolean {
    const pending = row.charge.status === 'pending';
    switch (this.filter) {
      case 'all':
        return true;
      case 'open':
        return pending;
      case 'unnotified':
        return pending && !row.sentCount;
      default:
        return row.state === this.filter;
    }
  }

  private lastNoticeKey(notice: BillingNotice | null): string {
    if (!notice) {
      return 'billing.neverSent';
    }
    if (notice.status === 'failed') {
      return 'billing.lastFailed';
    }
    return isTestNotice(notice) ? 'billing.lastTest' : 'billing.lastSent';
  }

  private dueKey(state: ChargeState, days: number): string {
    if (state === 'upcoming' && days === 1) {
      return 'billing.state.tomorrow';
    }
    if (state === 'overdue' && days === -1) {
      return 'billing.state.yesterday';
    }
    return `billing.state.${state}`;
  }

  trackById(_: number, row: ChargeRow): string {
    return row.charge.id;
  }

  get selectable(): ChargeRow[] {
    return this.rows.filter((r) => r.charge.status === 'pending');
  }

  get allSelected(): boolean {
    return this.selectable.every((r) => this.selected.has(r.charge.id));
  }

  get selectedRows(): ChargeRow[] {
    return this.allRows.filter((r) => this.selected.has(r.charge.id));
  }

  get selectedTotal(): number {
    return this.sum(this.selectedRows);
  }

  toggle(id: string): void {
    if (!this.selected.delete(id)) {
      this.selected.add(id);
    }
  }

  toggleAll(): void {
    const remove = this.allSelected;
    this.selectable.forEach(({ charge }) =>
      remove ? this.selected.delete(charge.id) : this.selected.add(charge.id)
    );
  }

  openForm(charge: BillingCharge | null = null): void {
    this.clearMessages();
    this.form = { charge };
  }

  async onSaved({ charges, notify }: SavedCharges): Promise<void> {
    this.form = null;
    this.clearMessages();
    await this.reload();
    const ids = new Set(charges.map((c) => c.id));
    if (charges.length > 1) {
      this.selected.clear();
      this.allRows
        .filter((r) => ids.has(r.charge.id) && r.charge.status === 'pending')
        .forEach((r) => this.selected.add(r.charge.id));
    }
    if (notify) {
      this.notify(this.allRows.filter((r) => ids.has(r.charge.id)));
      return;
    }
    const kind = charges[0].status === 'paid' ? 'paid' : 'pending';
    this.saved = {
      key: `billing.saved.${kind}${charges.length > 1 ? 'Many' : ''}`,
      n: charges.length
    };
  }

  notify(rows: ChargeRow[]): void {
    if (rows.length) {
      this.clearMessages();
      this.notices.open(rows);
    }
  }

  async onNotified(outcome: NoticeOutcome): Promise<void> {
    this.sent = outcome.sentTo.length ? outcome : null;
    outcome.notified.forEach((id) => this.selected.delete(id));
    await this.reload();
  }

  async setStatus(ids: string[], status: ChargeStatus): Promise<void> {
    this.busy = true;
    this.clearMessages();
    try {
      await this.billing.setStatus(ids, status);
      this.form = null;
      await this.reload();
    } catch (e) {
      this.showError(e);
    } finally {
      this.busy = false;
    }
  }

  async voidSelected(): Promise<void> {
    const ids = [...this.selected];
    if (confirm(this.translate.instant('billing.voidConfirm', { n: ids.length }))) {
      await this.setStatus(ids, 'void');
    }
  }

  private clearMessages(): void {
    this.error = '';
    this.saved = null;
    this.sent = null;
  }

  private showError(e: unknown): void {
    this.error = needsBillingMigration(e)
      ? this.translate.instant('billing.migrationMissing')
      : (e as { message?: string } | null)?.message ?? String(e);
  }
}
