import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges
} from '@angular/core';
import { AbstractControl, FormArray, FormBuilder, FormGroup, Validators } from '@angular/forms';

import { PdfService } from '@core/services/pdf.service';
import { SettingsService } from '@core/services/settings.service';
import { AuthService } from '@core/services/auth.service';
import { AttachmentService } from '@core/services/attachment.service';
import { IntakeValue } from '@core/models/intake.util';
import {
  attachmentSlot,
  AttachmentKind,
  AttachmentSubject,
  IntakeAttachment
} from '@core/models/intake-attachment.model';
import {
  accountNumberValidator,
  routingNumberValidator,
  ssnValidator
} from '@core/utils/us-validators';
import { US_STATES } from '@core/data/us-states';
import { citiesForState } from '@core/data/us-cities';
import { US_BANKS } from '@core/data/us-banks';

/**
 * Formulario de perfil del cliente (intake), bilingüe: contribuyente,
 * cónyuge, dependientes, preguntas de EIC, propiedad, cuenta propia, ingresos,
 * seguro médico, banco y firmas.
 *
 * Reglas duras que pidió el despacho:
 *  - SSN válido (formato + rangos que el SSA/IRS realmente emiten).
 *  - Cuenta bancaria: routing con dígito verificador ABA y número de cuenta
 *    de 4–17 dígitos. Si se dan datos bancarios, se pide además foto del
 *    cheque anulado, que es lo único que confirma que la cuenta es de verdad.
 *  - Cada dependiente declarado exige nombre, SSN y fecha de nacimiento. A
 *    los dependientes no se les piden fotos.
 *
 * Los adjuntos sólo pueden subirse con sesión iniciada (van a un bucket
 * privado, en la carpeta del propio usuario). En el formulario público
 * anónimo se muestran igual pero se avisa que la declaración no queda
 * completa hasta subirlos desde la cuenta — así no se pierde el prospecto.
 */
@Component({
  selector: 'app-client-profile-form',
  templateUrl: './client-profile-form.component.html'
})
export class ClientProfileFormComponent implements OnInit, OnChanges {
  @Input() initial: IntakeValue | null = null;
  @Input() userId: string | null = null;
  @Input() locked = false;
  @Input() mode: 'public' | 'internal' = 'internal';

  @Output() saveDraft = new EventEmitter<IntakeValue>();
  @Output() submitted = new EventEmitter<IntakeValue>();
  @Output() downloaded = new EventEmitter<IntakeValue>();

  form!: FormGroup;
  years: number[] = [];
  readonly filingOptions = [
    'single',
    'head_of_household',
    'married_joint',
    'married_separate',
    'widow'
  ];
  showAutofill = false;
  readonly states = US_STATES;
  readonly banks = US_BANKS;

  /** Adjuntos ya subidos, indexados por `attachmentSlot(...)`. */
  attachments: Record<string, IntakeAttachment> = {};
  /** true si el visitante puede subir archivos (necesita sesión). */
  canUpload = false;
  attachmentsLoaded = false;

  constructor(
    private readonly fb: FormBuilder,
    private readonly pdf: PdfService,
    private readonly settings: SettingsService,
    private readonly auth: AuthService,
    private readonly attachmentSvc: AttachmentService
  ) {
    const y = new Date().getFullYear();
    this.years = [y, y - 1, y - 2, y - 3];
  }

  get brandName(): string {
    return this.settings.biz.brandName;
  }

  get taxYear(): number {
    return this.form?.get('tax_year')?.value ?? this.settings.biz.taxYear;
  }

  /** Cities for the given state; keeps an already-saved custom value selectable. */
  cityOptions(state: unknown, current: unknown): string[] {
    const list = citiesForState(state as string);
    const cur = (current as string) || '';
    return cur && !list.includes(cur) ? [cur, ...list] : list;
  }

  bankOptions(current: unknown): string[] {
    const cur = (current as string) || '';
    return cur && !this.banks.includes(cur) ? [cur, ...this.banks] : this.banks;
  }

  private person(): FormGroup {
    return this.fb.group({
      first: [''],
      last: [''],
      ssn: ['', [ssnValidator()]],
      dob: [''],
      addr: [''],
      city: [''],
      state: [''],
      zip: [''],
      cell: [''],
      work: [''],
      home: [''],
      email: [''],
      occ: [''],
      pin: [''],
      id_type: [''],
      id_num: [''],
      id_state: [''],
      id_issue: [''],
      id_exp: ['']
    });
  }

  private depRow(): FormGroup {
    return this.fb.group({
      name: [''],
      dob: [''],
      ssn: ['', [ssnValidator()]],
      rel: [''],
      months: ['']
    });
  }

  async ngOnInit(): Promise<void> {
    this.form = this.fb.group({
      tax_year: [this.settings.biz.taxYear, Validators.required],
      customer_last_year: [''],
      referral: [''],
      filing: [''],
      taxpayer: this.person(),
      spouse: this.person(),
      dep_support: [''],
      daycare: [''],
      dependents: this.fb.array([this.depRow(), this.depRow(), this.depRow()]),
      dep_q1: [''],
      dep_q2: [''],
      dep_q3: [''],
      dep_q4: [''],
      dep_q5: [''],
      homeowner: [''],
      home_units: [''],
      self_emp: [''],
      se_bizname: [''],
      se_ein: [''],
      se_addr: [''],
      se_city: [''],
      se_state: [''],
      se_zip: [''],
      se_phone: [''],
      se_work: [''],
      se_email: [''],
      bank_int: [''],
      bank_int_amt: [''],
      unemp: [''],
      ira: [''],
      vc: [''],
      stocks: [''],
      ins_type: [''],
      ins_name: [''],
      ins_fid: [''],
      ins_member: [''],
      h1095: [''],
      h_year: [''],
      h_market: [''],
      h_hsa: [''],
      h_card: [''],
      h_emp: [''],
      bank_name: [''],
      bank_rout: ['', [routingNumberValidator()]],
      bank_acct: ['', [accountNumberValidator()]],
      sig_tp: [''],
      sig_tp_date: [''],
      sig_sp: [''],
      sig_sp_date: ['']
    });

    this.form.get('taxpayer.first')?.addValidators(Validators.required);
    this.form.get('taxpayer.last')?.addValidators(Validators.required);
    this.form.get('taxpayer.ssn')?.addValidators(Validators.required);
    this.form.get('taxpayer.email')?.addValidators(Validators.email);

    // Los datos bancarios son opcionales, pero si se empieza uno hay que
    // completar los tres: banco, ruta y cuenta.
    this.form.get('bank_acct')?.valueChanges.subscribe(() => this.syncBankRequired());
    this.form.get('bank_rout')?.valueChanges.subscribe(() => this.syncBankRequired());
    // Un dependiente con nombre obliga a poner su SSN.
    this.dependents.valueChanges.subscribe(() => this.syncDependentRequired());

    this.applyInitial();
    this.applyLock();

    this.canUpload = !!this.auth.userId;
    await this.loadAttachments();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (!this.form) {
      return;
    }
    if (changes['initial']) {
      this.applyInitial();
    }
    if (changes['locked']) {
      this.applyLock();
    }
  }

  get dependents(): FormArray {
    return this.form.get('dependents') as FormArray;
  }
  get taxpayer(): FormGroup {
    return this.form.get('taxpayer') as FormGroup;
  }
  get spouse(): FormGroup {
    return this.form.get('spouse') as FormGroup;
  }

  addDependent(): void {
    if (this.locked) {
      return;
    }
    this.dependents.push(this.depRow());
  }

  removeDependent(i: number): void {
    if (this.locked) {
      return;
    }
    this.dependents.removeAt(i);
    if (this.dependents.length === 0) {
      this.dependents.push(this.depRow());
    }
  }

  /** La fila tiene algo escrito en nombre, SSN o fecha de nacimiento. */
  depStarted(c: AbstractControl): boolean {
    return ['name', 'ssn', 'dob'].some((k) => !!String(c.get(k)?.value ?? '').trim());
  }

  // ---------------------------------------------------------------- reglas

  private setRequired(control: AbstractControl | null, required: boolean): void {
    if (!control) {
      return;
    }
    const has = control.hasValidator(Validators.required);
    if (required && !has) {
      control.addValidators(Validators.required);
      control.updateValueAndValidity({ emitEvent: false });
    } else if (!required && has) {
      control.removeValidators(Validators.required);
      control.updateValueAndValidity({ emitEvent: false });
    }
  }

  /** ¿El cliente está pidiendo depósito directo? */
  get bankRequested(): boolean {
    const f = this.form;
    return !!(
      String(f?.get('bank_acct')?.value ?? '').trim() ||
      String(f?.get('bank_rout')?.value ?? '').trim()
    );
  }

  private syncBankRequired(): void {
    const on = this.bankRequested;
    this.setRequired(this.form.get('bank_name'), on);
    this.setRequired(this.form.get('bank_rout'), on);
    this.setRequired(this.form.get('bank_acct'), on);
  }

  /** En cuanto se empieza un dependiente, nombre, SSN y fecha son obligatorios. */
  private syncDependentRequired(): void {
    this.dependents.controls.forEach((c) => {
      const started = this.depStarted(c);
      this.setRequired(c.get('name'), started);
      this.setRequired(c.get('ssn'), started);
      this.setRequired(c.get('dob'), started);
    });
  }

  get spouseDeclared(): boolean {
    return !!String(this.spouse?.get('first')?.value ?? '').trim();
  }

  // ----------------------------------------------------------- adjuntos

  slot(subject: AttachmentSubject, kind: AttachmentKind, index: number | null = null): string {
    return attachmentSlot(subject, kind, index);
  }

  has(subject: AttachmentSubject, kind: AttachmentKind, index: number | null = null): boolean {
    return !!this.attachments[this.slot(subject, kind, index)];
  }

  existing(
    subject: AttachmentSubject,
    kind: AttachmentKind,
    index: number | null = null
  ): IntakeAttachment | null {
    return this.attachments[this.slot(subject, kind, index)] ?? null;
  }

  onUploaded(att: IntakeAttachment): void {
    this.attachments[
      attachmentSlot(att.subject, att.kind, att.subject_index ?? null)
    ] = att;
  }

  onRemoved(att: IntakeAttachment): void {
    delete this.attachments[
      attachmentSlot(att.subject, att.kind, att.subject_index ?? null)
    ];
  }

  private async loadAttachments(): Promise<void> {
    const uid = this.auth.userId;
    if (!uid) {
      this.attachmentsLoaded = true;
      return;
    }
    try {
      const list = await this.attachmentSvc.listByUser(uid, this.taxYear);
      for (const a of list) {
        this.attachments[attachmentSlot(a.subject, a.kind, a.subject_index ?? null)] = a;
      }
    } catch (e) {
      console.warn('intake attachments', e);
    } finally {
      this.attachmentsLoaded = true;
    }
  }

  /**
   * Documentos que faltan. Se devuelven como claves de i18n para poder
   * enumerarlos en pantalla en el idioma activo.
   */
  get missingDocuments(): string[] {
    const missing: string[] = [];
    if (!this.has('taxpayer', 'id_photo')) {
      missing.push('doc.taxpayerId');
    }
    if (!this.has('taxpayer', 'ssn_photo')) {
      missing.push('doc.taxpayerSsn');
    }
    if (this.spouseDeclared) {
      if (!this.has('spouse', 'id_photo')) {
        missing.push('doc.spouseId');
      }
      if (!this.has('spouse', 'ssn_photo')) {
        missing.push('doc.spouseSsn');
      }
    }
    if (this.bankRequested && !this.has('taxpayer', 'void_check')) {
      missing.push('doc.voidCheck');
    }
    return missing;
  }

  /** Con sesión, los adjuntos bloquean el envío; sin sesión sólo se avisa. */
  get documentsBlockSubmit(): boolean {
    return this.canUpload && this.missingDocuments.length > 0;
  }

  // ------------------------------------------------------------- acciones

  private applyInitial(): void {
    if (!this.initial) {
      return;
    }
    const deps = this.initial['dependents'];
    if (Array.isArray(deps)) {
      this.dependents.clear({ emitEvent: false });
      deps.forEach(() => this.dependents.push(this.depRow(), { emitEvent: false }));
      if (this.dependents.length === 0) {
        this.dependents.push(this.depRow(), { emitEvent: false });
      }
    }
    this.form.patchValue(this.initial);
    this.showAutofill = this.mode === 'internal';
    this.syncBankRequired();
    this.syncDependentRequired();
  }

  private applyLock(): void {
    if (this.locked) {
      this.form.disable({ emitEvent: false });
    } else {
      this.form.enable({ emitEvent: false });
    }
  }

  onSaveDraft(): void {
    this.saveDraft.emit(this.form.getRawValue());
  }

  onSubmit(): void {
    this.form.markAllAsTouched();
    if (this.form.invalid || this.documentsBlockSubmit) {
      return;
    }
    this.submitted.emit(this.form.getRawValue());
  }

  onDownload(): void {
    const value = this.form.getRawValue();
    this.pdf.downloadProfile(value);
    this.downloaded.emit(value);
  }

  invalid(path: string): boolean {
    const c = this.form.get(path);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  /** Clave de i18n con el motivo concreto del error (SSN, routing, cuenta). */
  errorKey(path: string): string | null {
    const c = this.form.get(path);
    if (!c || !c.errors || !(c.touched || c.dirty)) {
      return null;
    }
    if (c.errors['required']) {
      return 'common.required';
    }
    if (c.errors['ssn']) {
      return 'val.ssn.' + c.errors['ssn'];
    }
    if (c.errors['routing']) {
      return 'val.routing.' + c.errors['routing'];
    }
    if (c.errors['account']) {
      return 'val.account.' + c.errors['account'];
    }
    if (c.errors['email']) {
      return 'val.email';
    }
    return 'common.required';
  }
}
