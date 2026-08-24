import { Component, OnInit } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';

import { SettingsService } from '@core/services/settings.service';
import { SiteSettings } from '@core/models/site-settings.model';
import { CHAT_DAYS, ChatHours, DEFAULT_CHAT_HOURS } from '@core/models/chat.model';

/**
 * Datos de la empresa (admin). Lo que se guarda aquí es lo que muestra toda
 * la parte pública: navbar, landing, contacto, pie de página y el membrete de
 * los PDF. El año fiscal también manda el aviso de temporada y el valor por
 * defecto de los formularios.
 */
@Component({
  selector: 'app-settings',
  templateUrl: './settings.component.html'
})
export class SettingsComponent implements OnInit {
  form!: FormGroup;
  saving = false;
  saved = false;
  error: string | null = null;

  /** true si los datos vienen de la base; false si aún son los de environment. */
  get fromDb(): boolean {
    return this.settings.loadedFromDb;
  }

  /**
   * Horario de atención del chat, día por día. Se edita fuera del formulario
   * reactivo porque es una rejilla, y se vuelve a armar al guardar.
   */
  chatDays: { key: string; enabled: boolean; from: string; to: string }[] = [];

  /** Zonas horarias de EE. UU. que puede necesitar un despacho. */
  readonly timezones = [
    'America/New_York',
    'America/Chicago',
    'America/Denver',
    'America/Phoenix',
    'America/Los_Angeles',
    'America/Anchorage',
    'Pacific/Honolulu',
    'America/Puerto_Rico'
  ];

  /** Años ofrecidos en el desplegable de año fiscal. */
  readonly years: number[] = (() => {
    const now = new Date().getFullYear();
    return [now + 1, now, now - 1, now - 2, now - 3, now - 4];
  })();

  constructor(
    private readonly fb: FormBuilder,
    private readonly settings: SettingsService
  ) {}

  ngOnInit(): void {
    const s = this.settings.biz;
    this.form = this.fb.group({
      brandName: [s.brandName, [Validators.required]],
      brandShortName: [s.brandShortName, [Validators.required]],
      brandInitials: [s.brandInitials, [Validators.required, Validators.maxLength(4)]],

      addressLine1: [s.addressLine1, [Validators.required]],
      addressLine2: [s.addressLine2, [Validators.required]],
      mapQuery: [s.mapQuery],
      phone: [s.phone, [Validators.required]],
      phoneHref: [s.phoneHref, [Validators.required]],
      fax: [s.fax],
      email: [s.email, [Validators.required, Validators.email]],
      whatsappNumber: [s.whatsappNumber],
      messengerUrl: [s.messengerUrl],
      marketingSite: [s.marketingSite],

      hoursWeekdays: [s.hoursWeekdays, [Validators.required]],
      hoursSaturday: [s.hoursSaturday],
      hoursSunday: [s.hoursSunday],

      yearsExperience: [s.yearsExperience, [Validators.required, Validators.min(0)]],
      clientsServed: [s.clientsServed, [Validators.required, Validators.min(0)]],

      taxYear: [s.taxYear, [Validators.required]],
      seasonOpenDate: [s.seasonOpenDate],
      documentsLeadWeeks: [s.documentsLeadWeeks, [Validators.required, Validators.min(0)]],

      chatEnabled: [s.chatEnabled],
      chatTimezone: [s.chatTimezone, [Validators.required]]
    });

    const hours: ChatHours = s.chatHours ?? DEFAULT_CHAT_HOURS;
    this.chatDays = CHAT_DAYS.map((key) => {
      const slot = hours[key];
      return {
        key,
        enabled: !!slot,
        from: slot?.[0] ?? '10:00',
        to: slot?.[1] ?? '18:00'
      };
    });
  }

  /** Rejilla de días → el objeto que guarda la base. */
  private buildChatHours(): ChatHours {
    const out: ChatHours = {};
    for (const d of this.chatDays) {
      out[d.key] = d.enabled ? [d.from, d.to] : null;
    }
    return out;
  }

  invalid(name: string): boolean {
    const c = this.form.get(name);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  /** Deriva el href de teléfono a partir del número escrito. */
  syncPhoneHref(): void {
    const digits = String(this.form.get('phone')?.value ?? '').replace(/\D+/g, '');
    if (digits) {
      this.form.get('phoneHref')?.setValue(digits.length === 10 ? `+1${digits}` : `+${digits}`);
    }
  }

  async save(): Promise<void> {
    this.form.markAllAsTouched();
    this.saved = false;
    this.error = null;
    if (this.form.invalid) {
      return;
    }
    this.saving = true;
    try {
      await this.settings.save({
        ...(this.form.getRawValue() as SiteSettings),
        chatHours: this.buildChatHours()
      });
      this.saved = true;
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.saving = false;
    }
  }
}
