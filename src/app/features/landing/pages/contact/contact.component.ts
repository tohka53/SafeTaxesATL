import { Component } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';

import { EmailService } from '@core/services/email.service';
import { PdfService } from '@core/services/pdf.service';
import { SettingsService } from '@core/services/settings.service';

@Component({
  selector: 'app-contact',
  templateUrl: './contact.component.html'
})
export class ContactComponent {
  form: FormGroup;
  saving = false;
  success = false;

  /** Mismos servicios que la landing, para el desplegable de consulta. */
  readonly serviceOptions = ['taxes', 'bookkeeping', 'payroll', 'notary'];

  constructor(
    private readonly fb: FormBuilder,
    private readonly email: EmailService,
    private readonly pdf: PdfService,
    private readonly settings: SettingsService,
    private readonly sanitizer: DomSanitizer
  ) {
    this.form = this.fb.group({
      name: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      phone: [''],
      service: [''],
      message: ['', [Validators.required]]
    });
  }

  get biz() {
    return this.settings.biz;
  }

  /** Mapa embebido (Google Maps sin API key) de la dirección del despacho. */
  get mapUrl(): SafeResourceUrl {
    return this.sanitizer.bypassSecurityTrustResourceUrl(
      `https://www.google.com/maps?q=${encodeURIComponent(this.biz.mapQuery)}&output=embed`
    );
  }

  invalid(control: string): boolean {
    const c = this.form.get(control);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  async onSubmit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid) {
      return;
    }
    this.saving = true;
    const raw = this.form.getRawValue();
    // El servicio seleccionado viaja dentro del mensaje para que el correo
    // llegue completo sin cambiar la firma de EmailService.
    const payload = {
      name: raw.name,
      email: raw.email,
      phone: raw.phone,
      message: raw.service ? `[${raw.service}] ${raw.message}` : raw.message
    };

    // Download a copy + best-effort email.
    this.pdf.downloadContactCopy(payload);
    await this.email.sendContact(payload);

    this.saving = false;
    this.success = true;
    this.form.reset({ name: '', email: '', phone: '', service: '', message: '' });
  }
}
