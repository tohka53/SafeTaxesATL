import { Component, OnInit } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

import { AuthService } from '@core/services/auth.service';
import { LeadService } from '@core/services/lead.service';
import { EmailService } from '@core/services/email.service';
import { PdfService } from '@core/services/pdf.service';
import { FormDefService } from '@core/services/form-def.service';
import { SettingsService } from '@core/services/settings.service';
import { IntakeValue } from '@core/models/intake.util';
import { FormDef } from '@core/models/form-def.model';
import { Profile } from '@core/models/profile.model';
import { Submitter } from '@core/models/lead.model';
import { environment } from '@env/environment';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Relleno público de cualquier formulario: descarga el PDF, guarda el registro
 * y avisa por correo al despacho.
 *
 * Se llega por dos caminos y los dos acaban aquí:
 *  · /formulario/:type          — el catálogo del sitio nuevo
 *  · /formsc, /formispa, …      — los enlaces cortos de siempre, que traen el
 *    tipo en `route.data` (ver features/landing/legacy-form-routes.ts)
 *
 * Antes de enviar pide nombre y correo de QUIEN envía. No basta con lo que
 * traiga el formulario: en el alta de un empleado esos campos son del empleado,
 * no del contable que lo manda, y el despacho necesita saber a quién responder.
 */
@Component({
  selector: 'app-public-form',
  templateUrl: './public-form.component.html'
})
export class PublicFormComponent implements OnInit {
  loading = true;
  saving = false;
  success = false;
  emailSent = false;

  formType = 'client_profile';
  isCustom = true;
  def: FormDef | null = null;
  initial: IntakeValue | null = null;

  /** Enlace corto por el que entró, si vino por uno. */
  legacySlug: string | null = null;

  /** Quién envía. Obligatorio: sin esto el registro no sirve para nada. */
  submitter: Submitter = { name: '', email: '' };
  submitterError = '';
  /**
   * El envío llegó por correo pero no se pudo guardar en la base. Se le dice,
   * porque si no queda un registro fantasma que el despacho no verá en la
   * bandeja aunque el visitante crea que sí.
   */
  saveFailed = false;

  constructor(
    private readonly route: ActivatedRoute,
    public readonly auth: AuthService,
    private readonly lead: LeadService,
    private readonly email: EmailService,
    private readonly pdf: PdfService,
    private readonly formDefs: FormDefService,
    private readonly settings: SettingsService,
    private readonly translate: TranslateService
  ) {}

  async ngOnInit(): Promise<void> {
    const snap = this.route.snapshot;

    // El tipo viene del :type del catálogo o del `data` del enlace corto.
    this.formType =
      snap.paramMap.get('type') ?? (snap.data['formType'] as string) ?? 'client_profile';
    this.legacySlug = (snap.data['legacySlug'] as string) ?? null;

    // /formen y /formispa existían precisamente para fijar el idioma.
    const forceLang = snap.data['forceLang'] as 'en' | 'es' | undefined;
    if (forceLang && this.translate.currentLang !== forceLang) {
      this.translate.use(forceLang);
    }

    this.isCustom = this.formType === 'client_profile';
    if (!this.isCustom) {
      this.def = await this.formDefs.getById(this.formType);
      if (!this.def) {
        this.isCustom = true;
        this.formType = 'client_profile';
      }
    }
    this.initial = this.isCustom
      ? this.fromProfile(this.auth.profile)
      : { taxYear: this.settings.biz.taxYear ?? new Date().getFullYear() };

    // Con sesión ya sabemos quién es; se puede corregir si envía por otro.
    const p = this.auth.profile;
    if (p) {
      this.submitter = { name: p.full_name ?? '', email: p.email ?? '' };
    }
    this.loading = false;
  }

  /** Nombre y correo son obligatorios; el resto lo valida cada formulario. */
  private validateSubmitter(): boolean {
    const name = this.submitter.name.trim();
    const email = this.submitter.email.trim();
    if (!name || !email) {
      this.submitterError = this.translate.instant('pf.whoRequired');
      return false;
    }
    if (!EMAIL_RE.test(email)) {
      this.submitterError = this.translate.instant('val.email');
      return false;
    }
    this.submitterError = '';
    return true;
  }

  get biz() {
    return this.settings.biz;
  }

  get title(): string {
    if (this.isCustom) {
      return this.translate.instant('pf.title');
    }
    const lang = this.translate.currentLang || 'en';
    return this.def ? (lang === 'en' ? this.def.en : this.def.es) : '';
  }

  private fromProfile(p: Profile | null): IntakeValue | null {
    if (!p) {
      return null;
    }
    const parts = (p.full_name ?? '').trim().split(' ');
    return {
      taxpayer: {
        first: parts[0] ?? '',
        last: parts.slice(1).join(' ') ?? '',
        ssn: p.ssn,
        email: p.email,
        cell: p.phone,
        addr: p.address_line1,
        city: p.city,
        state: p.state,
        zip: p.zip,
        occ: p.employer
      },
      bank_name: p.bank_name,
      bank_acct: p.bank_account_number,
      bank_rout: p.bank_routing_number
    };
  }

  async onSubmit(raw: IntakeValue): Promise<void> {
    // Se valida antes de tocar nada: si falta quién envía, no queremos ni
    // haberle descargado el PDF ni haber mandado el correo.
    if (!this.validateSubmitter()) {
      document
        .getElementById('quien-envia')
        ?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    this.saving = true;
    this.success = false;
    const lang = this.translate.currentLang || 'en';

    let pdfBlob: Blob;
    let name = '';
    let email: string | undefined;
    let phone: string | undefined;

    if (this.isCustom) {
      this.pdf.downloadProfile(raw); // download to device
      pdfBlob = this.pdf.profilePdfBlob(raw);
      const tp = (raw['taxpayer'] ?? {}) as Record<string, any>;
      name = `${tp['first'] ?? ''} ${tp['last'] ?? ''}`.trim();
      email = tp['email'];
      phone = tp['cell'];
    } else {
      const def = this.def!;
      this.pdf.downloadGeneric(def, raw, lang);
      pdfBlob = this.pdf.genericPdfBlob(def, raw, lang);
      name =
        raw['client'] ||
        raw['clientName'] ||
        [raw['firstName'], raw['lastName']].filter(Boolean).join(' ') ||
        raw['businessName'] ||
        '';
      email = raw['email'] || raw['bizEmail'];
      phone = raw['cellPhone'] || raw['bizPhone'] || raw['contactPhone'];
    }

    // Si el formulario no trae nombre/correo propios, valen los de quien envía.
    name = name || this.submitter.name.trim();
    email = email || this.submitter.email.trim();

    // El registro: tipo, datos clave, quién lo mandó y el snapshot completo.
    let saved = true;
    try {
      await this.lead.createForType(
        this.formType,
        raw,
        this.submitter,
        this.auth.userId ?? null,
        this.legacySlug
      );
    } catch (e) {
      console.warn('lead', e);
      saved = false;
    }
    this.saveFailed = !saved;

    // Email to the inbox (FormSubmit) with the PDF attached.
    const r = await this.email.sendSubmission({
      subject: `Nuevo formulario (${this.title}) — ${name}`,
      name,
      email,
      phone,
      pdfBlob,
      pdfName: `${environment.brandSlug}_${this.formType}.pdf`,
      formTitle: this.title
    });
    this.emailSent = r.sent;

    this.saving = false;
    this.success = true;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}
