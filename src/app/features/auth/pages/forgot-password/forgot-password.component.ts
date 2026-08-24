import { Component } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';

import { AuthService } from '@core/services/auth.service';
import { SettingsService } from '@core/services/settings.service';

/**
 * "Olvidé mi contraseña": pide el correo y dispara el enlace de Supabase.
 *
 * La pantalla responde lo mismo exista o no la cuenta. Decir "ese correo no
 * está registrado" convertiría el formulario en una forma de averiguar qué
 * clientes tiene el despacho.
 */
@Component({
  selector: 'app-forgot-password',
  templateUrl: './forgot-password.component.html'
})
export class ForgotPasswordComponent {
  form: FormGroup;
  loading = false;
  sent = false;
  error = '';

  constructor(
    private readonly fb: FormBuilder,
    private readonly auth: AuthService,
    private readonly settings: SettingsService
  ) {
    this.form = this.fb.group({
      email: ['', [Validators.required, Validators.email]]
    });
  }

  get biz() {
    return this.settings.biz;
  }

  get sentTo(): string {
    return String(this.form.get('email')?.value ?? '');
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
    this.loading = true;
    this.error = '';
    try {
      await this.auth.sendPasswordReset(this.form.getRawValue().email);
      this.sent = true;
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message ?? '';
      // Supabase limita los reenvíos; ese caso sí conviene explicarlo.
      this.error = /rate|too many|seconds/i.test(msg) ? 'rate' : 'generic';
    } finally {
      this.loading = false;
    }
  }
}
