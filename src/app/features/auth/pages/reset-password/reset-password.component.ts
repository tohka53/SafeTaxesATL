import { Component, OnDestroy, OnInit } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ValidationErrors, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';

import { AuthService } from '@core/services/auth.service';

/** Mínimo de caracteres exigido a una contraseña nueva. */
export const MIN_PASSWORD = 8;

/** Las dos contraseñas deben coincidir. */
function passwordsMatch(group: AbstractControl): ValidationErrors | null {
  const a = group.get('password')?.value;
  const b = group.get('confirm')?.value;
  return !b || a === b ? null : { mismatch: true };
}

/**
 * Pantalla a la que llega el enlace del correo de recuperación.
 *
 * Supabase entrega el resultado en el fragmento de la URL (#access_token=…
 * o #error=…). Como `detectSessionInUrl` está activo, el SDK ya creó una
 * sesión de recuperación cuando este componente arranca: por eso la ruta NO
 * lleva `guestGuard` — el usuario está técnicamente autenticado.
 *
 * La misma pantalla sirve para cambiar la contraseña estando dentro: ahí se
 * abre como /auth/password, dentro del CRM.
 */
@Component({
  selector: 'app-reset-password',
  templateUrl: './reset-password.component.html'
})
export class ResetPasswordComponent implements OnInit, OnDestroy {
  readonly minPassword = MIN_PASSWORD;

  form: FormGroup;
  loading = false;
  done = false;
  error = '';
  /** Mensaje que vino en el propio enlace (caducado, ya usado…). */
  linkError = '';
  hasSession = false;
  checking = true;

  private sub?: Subscription;
  private grace?: ReturnType<typeof setTimeout>;

  /**
   * Cuánto esperamos a que aparezca la sesión de recuperación antes de dar el
   * enlace por malo. `detectSessionInUrl` procesa el fragmento de forma
   * asíncrona, así que al abrir el correo en el móvil es normal que `getSession`
   * conteste `null` y la sesión llegue un instante después. Sin esta espera se
   * le enseña "el enlace ya no es válido" a alguien cuyo enlace es perfecto.
   */
  private static readonly SESSION_GRACE_MS = 4000;

  constructor(
    private readonly fb: FormBuilder,
    private readonly auth: AuthService,
    private readonly router: Router
  ) {
    this.form = this.fb.group(
      {
        password: ['', [Validators.required, Validators.minLength(MIN_PASSWORD)]],
        confirm: ['', [Validators.required]]
      },
      { validators: passwordsMatch }
    );
  }

  async ngOnInit(): Promise<void> {
    this.readLinkError();

    // Si el propio enlace ya viene con un error (caducado, ya usado), no hay
    // nada que esperar: se lo decimos y punto.
    if (this.linkError) {
      this.checking = false;
    }

    await this.auth.ready;

    this.sub = this.auth.session$.subscribe((session) => {
      this.hasSession = !!session;
      if (session) {
        this.stopWaiting();
      }
    });

    // Sin sesión todavía: le damos su margen al SDK antes de rendirnos.
    if (!this.hasSession && !this.linkError) {
      this.grace = setTimeout(
        () => this.stopWaiting(),
        ResetPasswordComponent.SESSION_GRACE_MS
      );
    }
  }

  private stopWaiting(): void {
    this.checking = false;
    if (this.grace) {
      clearTimeout(this.grace);
      this.grace = undefined;
    }
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    if (this.grace) {
      clearTimeout(this.grace);
    }
  }

  /** Supabase informa los fallos del enlace en el hash, no en la query. */
  private readLinkError(): void {
    if (typeof window === 'undefined') {
      return;
    }
    const raw = window.location.hash.startsWith('#')
      ? window.location.hash.slice(1)
      : window.location.hash;
    if (!raw) {
      return;
    }
    const params = new URLSearchParams(raw);
    const desc = params.get('error_description') ?? params.get('error');
    if (desc) {
      this.linkError = decodeURIComponent(desc.replace(/\+/g, ' '));
    }
  }

  invalid(control: string): boolean {
    const c = this.form.get(control);
    return !!c && c.invalid && (c.touched || c.dirty);
  }

  get mismatch(): boolean {
    return (
      this.form.hasError('mismatch') &&
      !!this.form.get('confirm')?.touched
    );
  }

  async onSubmit(): Promise<void> {
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.hasSession) {
      return;
    }
    this.loading = true;
    this.error = '';
    try {
      await this.auth.updatePassword(this.form.getRawValue().password);
      this.done = true;
      // Limpia el token del hash para que no quede en el historial.
      history.replaceState(null, '', window.location.pathname);
    } catch (e: unknown) {
      const msg = (e as { message?: string })?.message ?? '';
      this.error = /same.*password|should be different/i.test(msg)
        ? 'same'
        : /expired|invalid/i.test(msg)
          ? 'expired'
          : 'generic';
    } finally {
      this.loading = false;
    }
  }

  async goIn(): Promise<void> {
    await this.router.navigateByUrl(this.auth.homeRouteForRole(this.auth.role));
  }
}
