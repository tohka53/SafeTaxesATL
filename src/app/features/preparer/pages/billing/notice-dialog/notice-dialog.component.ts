import { Component, ElementRef, EventEmitter, OnDestroy, Output, ViewChild } from '@angular/core';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { TranslateService } from '@ngx-translate/core';

import { BillingNoticeError, BillingService } from '@core/services/billing.service';
import { ChargeRow, NoticeChannel, NoticePreview } from '@core/models/billing.model';

interface Recipient {
  row: ChargeRow;
  requestId: string;
  preview: NoticePreview | null;
  html: SafeHtml | null;
  delivered: Set<NoticeChannel>;
  progress: 'ready' | 'sending' | 'sent' | 'failed';
  reason: string;
}

export interface NoticeOutcome {
  notified: string[];
  sentTo: string[];
  test: boolean;
  unlogged: boolean;
}

const CHANNELS: NoticeChannel[] = ['email', 'sms'];
const CHARGE_ERRORS = ['charge_not_found', 'charge_closed', 'channel_unavailable'];
const SENDER_ERRORS = ['unreachable', 'unauthorized', 'forbidden'];

/**
 * Envío de avisos de cobro, para uno o para varios cobros a la vez.
 *
 * Autor: Miguel Eduardo Cabrera Girón
 * Fecha: 2026-12-25
 *
 * Ningún aviso sale solo: siempre pasa por aquí, con la vista previa que arma la
 * misma Edge Function que lo envía. Con varios, la lista deja ver el de cada
 * cliente y los avisos salen uno por uno, para no pasar el límite por segundo
 * del proveedor de correo y poder detenerse a la mitad.
 *
 * Si uno falla se sigue con los demás y al final se puede reintentar sólo los
 * que faltan; cada intento repite su request_id, así que a nadie le llega dos
 * veces. Los fallos que afectarían a todos (sin sesión, función sin desplegar,
 * prueba sin activar) detienen el envío en el primero.
 */
@Component({
  selector: 'app-notice-dialog',
  templateUrl: './notice-dialog.component.html'
})
export class NoticeDialogComponent implements OnDestroy {
  @Output() readonly finished = new EventEmitter<NoticeOutcome>();

  @ViewChild('host', { static: true })
  private readonly host!: ElementRef<HTMLDialogElement>;
  @ViewChild('list')
  private readonly list?: ElementRef<HTMLElement>;

  recipients: Recipient[] = [];
  shown: Recipient | null = null;
  channels: Record<NoticeChannel, boolean> = { email: false, sms: false };
  testInbox: string | null = null;

  sending = false;
  stopping = false;
  position = 0;
  batch = 0;
  errorKey = '';
  needsActivation = false;

  private available: Record<NoticeChannel, boolean> | null = null;
  private outcome: NoticeOutcome | null = null;

  constructor(
    private readonly billing: BillingService,
    private readonly translate: TranslateService,
    private readonly sanitizer: DomSanitizer
  ) {}

  ngOnDestroy(): void {
    this.stopping = true;
  }

  open(rows: ChargeRow[]): void {
    this.recipients = rows.map((row) => ({
      row,
      requestId: '',
      preview: null,
      html: null,
      delivered: new Set(),
      progress: 'ready',
      reason: ''
    }));
    this.channels = { email: false, sms: false };
    this.available = null;
    this.outcome = null;
    this.errorKey = '';
    this.needsActivation = false;
    this.host.nativeElement.showModal();
    void this.show(this.recipients[0]);
  }

  async show(recipient: Recipient): Promise<void> {
    this.shown = recipient;
    this.errorKey = '';
    if (recipient.preview) {
      return;
    }
    try {
      const preview = await this.billing.previewNotice(recipient.row.charge.id);
      recipient.preview = preview;
      recipient.requestId ||= preview.request_id;
      recipient.html = preview.email && this.sanitizer.bypassSecurityTrustHtml(preview.email.html);
      if (!this.available) {
        this.available = preview.available;
        this.testInbox = preview.test_inbox;
        this.channels.email = this.canUse('email');
      }
    } catch (e) {
      if (this.shown === recipient) {
        this.errorKey = this.keyFor(e);
      }
    }
  }

  get many(): boolean {
    return this.recipients.length > 1;
  }

  get total(): number {
    return this.recipients.reduce((sum, r) => sum + r.row.charge.amount, 0);
  }

  get sentCount(): number {
    return this.recipients.filter((r) => r.progress === 'sent').length;
  }

  get failedCount(): number {
    return this.recipients.filter((r) => r.progress === 'failed').length;
  }

  /** Avisos que faltan por salir con los canales elegidos. */
  get queue(): Recipient[] {
    return this.recipients.filter((r) => this.missing(r).length > 0);
  }

  get sendKey(): string {
    if (this.sending) {
      return this.many ? 'billing.notice.progress' : 'billing.notice.sending';
    }
    if (!this.many) {
      return 'billing.notify';
    }
    return this.outcome ? 'billing.notice.sendMissing' : 'billing.notice.sendMany';
  }

  reached(channel: NoticeChannel): number {
    return this.recipients.filter((r) => this.reaches(r, channel)).length;
  }

  isOn(channel: NoticeChannel): boolean {
    return !!this.available?.[channel];
  }

  canUse(channel: NoticeChannel): boolean {
    return this.isOn(channel) && this.reached(channel) > 0;
  }

  private reaches({ row, preview }: Recipient, channel: NoticeChannel): boolean {
    if (preview) {
      return !!preview[channel];
    }
    return !!(channel === 'email' ? row.charge.client_email : row.charge.client_phone);
  }

  private missing(recipient: Recipient): NoticeChannel[] {
    return CHANNELS.filter(
      (c) => this.channels[c] && this.reaches(recipient, c) && !recipient.delivered.has(c)
    );
  }

  async send(): Promise<void> {
    const queue = this.queue;
    if (this.sending || !queue.length) {
      return;
    }
    const outcome = (this.outcome ??= {
      notified: [],
      sentTo: [],
      test: !!this.testInbox,
      unlogged: false
    });
    this.sending = true;
    this.stopping = false;
    this.errorKey = '';
    this.needsActivation = false;
    this.batch = queue.length;
    for (const [i, recipient] of queue.entries()) {
      this.position = i + 1;
      await this.deliver(recipient, outcome);
      if (this.stopping || this.errorKey || this.needsActivation) {
        break;
      }
    }
    this.sending = false;
    if (!this.queue.length) {
      this.close();
    } else if (this.failedCount) {
      this.recipients.sort((a, b) => Number(b.progress === 'failed') - Number(a.progress === 'failed'));
      this.list?.nativeElement.scrollTo({ top: 0 });
    }
  }

  private async deliver(recipient: Recipient, outcome: NoticeOutcome): Promise<void> {
    const { charge } = recipient.row;
    recipient.progress = 'sending';
    recipient.reason = '';
    recipient.requestId ||= crypto.randomUUID();
    try {
      const results = await this.billing.sendNotice(
        charge.id,
        this.missing(recipient),
        recipient.requestId
      );
      const rejected = results.filter((r) => r.status === 'failed');
      for (const result of results) {
        if (result.status === 'sent') {
          recipient.delivered.add(result.channel);
          outcome.sentTo.push(result.recipient);
        }
        outcome.unlogged ||= !result.logged;
      }
      if (!rejected.length) {
        recipient.progress = 'sent';
        outcome.notified.push(charge.id);
      } else if (rejected.some((r) => r.error === 'test_activation')) {
        recipient.progress = 'ready';
        this.needsActivation = true;
      } else {
        recipient.progress = 'failed';
        recipient.reason = rejected.map((r) => r.error).join(' · ');
      }
    } catch (e) {
      const code = e instanceof BillingNoticeError ? e.code : '';
      if (SENDER_ERRORS.includes(code)) {
        recipient.progress = 'ready';
        this.errorKey = this.keyFor(e);
      } else {
        recipient.progress = 'failed';
        recipient.reason = this.translate.instant(this.keyFor(e));
      }
    }
  }

  close(): void {
    this.host.nativeElement.close();
  }

  onCancel(event: Event): void {
    if (this.sending) {
      event.preventDefault();
    }
  }

  onClosed(): void {
    this.recipients = [];
    this.shown = null;
    if (this.outcome) {
      this.finished.emit(this.outcome);
    }
  }

  private keyFor(e: unknown): string {
    const code = e instanceof BillingNoticeError ? e.code : '';
    return `billing.err.${[...CHARGE_ERRORS, ...SENDER_ERRORS].includes(code) ? code : 'generic'}`;
  }
}
