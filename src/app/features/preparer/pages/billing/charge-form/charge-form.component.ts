import {
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnChanges,
  Output,
  SimpleChanges
} from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { BillingService, needsBillingMigration } from '@core/services/billing.service';
import { SettingsService } from '@core/services/settings.service';
import {
  BillingCharge,
  BillingClient,
  ChargeTerms,
  clientLabel,
  officeToday
} from '@core/models/billing.model';

type Field = 'clients' | 'name' | 'contact' | 'concept' | 'amount' | 'due_date' | 'paid_on';

export interface SavedCharges {
  charges: BillingCharge[];
  notify: boolean;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Formulario de cobro: crear uno, crear el mismo para varios clientes o editar.
 *
 * Autor: Miguel Eduardo Cabrera Girón
 * Fecha: 2026-12-25
 *
 * Con `client` el cobro es siempre de esa persona, que es como se usa dentro de
 * su perfil. Sin él, el cliente se busca en `directory` o se escribe a mano; en
 * ese caso, si el correo es de alguien con cuenta, el cobro queda en su perfil.
 *
 * «Ya está pagado» registra un cobro hecho de antemano: se guarda cerrado, con
 * su fecha de pago, y no ofrece enviar ningún aviso.
 */
@Component({
  selector: 'app-charge-form',
  templateUrl: './charge-form.component.html'
})
export class ChargeFormComponent implements OnChanges {
  @Input() charge: BillingCharge | null = null;
  @Input() client: BillingClient | null = null;
  @Input() directory: BillingClient[] = [];

  @Output() readonly saved = new EventEmitter<SavedCharges>();
  @Output() readonly voided = new EventEmitter<BillingCharge>();
  @Output() readonly cancelled = new EventEmitter<void>();

  readonly label = clientLabel;
  readonly picked = new Set<BillingClient>();

  recipient!: BillingClient;
  terms!: ChargeTerms;
  several = false;
  search = '';
  paid = false;
  today = '';

  problems = new Set<Field>();
  saving = false;
  error = '';

  private submitted = false;

  constructor(
    private readonly billing: BillingService,
    private readonly settings: SettingsService,
    private readonly translate: TranslateService,
    private readonly host: ElementRef<HTMLElement>
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['charge'] || changes['client']) {
      this.reset();
      setTimeout(() => this.host.nativeElement.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    }
  }

  private reset(): void {
    const { charge } = this;
    this.today = officeToday(this.settings.biz.chatTimezone);
    this.recipient = charge
      ? {
          id: charge.client_id,
          name: charge.client_name,
          email: charge.client_email ?? '',
          phone: charge.client_phone ?? ''
        }
      : { ...(this.client ?? { id: null, name: '', email: '', phone: '' }) };
    this.terms = {
      lang: charge?.lang ?? (this.translate.currentLang === 'es' ? 'es' : 'en'),
      concept: charge?.concept ?? '',
      amount: charge?.amount ?? null,
      due_date: charge?.due_date ?? '',
      note: charge?.note ?? '',
      paid_on: this.today
    };
    this.several = false;
    this.paid = false;
    this.picked.clear();
    this.search = '';
    this.submitted = false;
    this.problems.clear();
    this.error = '';
  }

  get submitKey(): string {
    if (this.saving) {
      return 'common.saving';
    }
    const many = this.several && this.picked.size > 1;
    if (this.paid) {
      return many ? 'billing.createMany' : 'common.save';
    }
    return many ? 'billing.createManyAndNotify' : 'billing.saveAndNotify';
  }

  onNameInput(value: string, input: HTMLInputElement): void {
    const known = this.client ? null : this.directory.find((c) => clientLabel(c) === value);
    if (known) {
      this.recipient = { ...known };
      input.value = known.name;
    } else {
      this.recipient.name = value;
      this.recipient.id = null;
    }
  }

  get found(): BillingClient[] {
    const text = this.search.trim().toLowerCase();
    return this.directory.filter((c) =>
      `${c.name} ${c.email} ${c.phone}`.toLowerCase().includes(text)
    );
  }

  get allPicked(): boolean {
    const found = this.found;
    return found.length > 0 && found.every((c) => this.picked.has(c));
  }

  toggle(client: BillingClient): void {
    if (!this.picked.delete(client)) {
      this.picked.add(client);
    }
    this.recheck();
  }

  toggleAll(): void {
    const remove = this.allPicked;
    this.found.forEach((c) => (remove ? this.picked.delete(c) : this.picked.add(c)));
    this.recheck();
  }

  recheck(): void {
    if (this.submitted) {
      this.problems = this.findProblems();
    }
  }

  private findProblems(): Set<Field> {
    const problems = new Set<Field>();
    const { concept, amount, due_date, paid_on } = this.terms;
    if (this.several) {
      if (!this.picked.size) {
        problems.add('clients');
      }
    } else {
      const email = this.recipient.email.trim();
      if (!this.recipient.name.trim()) {
        problems.add('name');
      }
      if (email ? !EMAIL.test(email) : !this.recipient.phone.trim()) {
        problems.add('contact');
      }
    }
    if (!concept.trim()) {
      problems.add('concept');
    }
    if (!amount || amount < 0.01) {
      problems.add('amount');
    }
    if (this.paid && (!paid_on || paid_on > this.today)) {
      problems.add('paid_on');
    }
    if (!this.paid && !due_date) {
      problems.add('due_date');
    }
    return problems;
  }

  async save(notify: boolean): Promise<void> {
    this.submitted = true;
    this.recheck();
    if (this.problems.size || this.saving) {
      return;
    }
    this.saving = true;
    this.error = '';
    try {
      const terms = { ...this.terms, paid_on: this.paid ? this.terms.paid_on : null };
      const charges = this.charge
        ? [await this.billing.update(this.charge.id, this.linked(), terms)]
        : await this.billing.create(this.several ? [...this.picked] : [this.linked()], terms);
      this.saved.emit({ charges, notify: notify && !this.paid });
    } catch (e) {
      this.error = needsBillingMigration(e)
        ? this.translate.instant('billing.migrationMissing')
        : (e as { message?: string })?.message ?? String(e);
    } finally {
      this.saving = false;
    }
  }

  private linked(): BillingClient {
    const email = this.recipient.email.trim().toLowerCase();
    const account = this.directory.find((c) => c.id && c.email && c.email.toLowerCase() === email);
    return {
      ...this.recipient,
      id: this.client?.id ?? this.recipient.id ?? account?.id ?? null
    };
  }
}
