import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { AuthSession } from '@supabase/supabase-js';

import { SupabaseService } from './supabase.service';
import { Profile } from '@core/models/profile.model';
import { UserRole, isStaffRole } from '@core/models/user-role.enum';
import { environment } from '@env/environment';

/**
 * A dónde devuelven los correos de Supabase (confirmación y restablecimiento).
 *
 * Usamos el origen real del navegador y NO `environment.siteUrl`: el mismo
 * bundle de producción se sirve desde safetaxesatl.vercel.app, desde las URLs
 * de preview de Vercel y desde localhost cuando se prueba el build. Con un
 * valor fijo, quien pide el enlace desde una de esas otras direcciones acaba
 * aterrizando en otra distinta — y si es una preview, en una donde su sesión de
 * recuperación no vale.
 *
 * `environment.siteUrl` queda de red de seguridad para cuando no hay `window`.
 *
 * IMPORTANTE: cada origen que se use tiene que estar en Supabase →
 * Authentication → URL Configuration → Redirect URLs, o Supabase lo ignora y
 * manda al Site URL del proyecto.
 */
function redirectBase(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return environment.siteUrl;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly _session$ = new BehaviorSubject<AuthSession | null>(null);
  private readonly _profile$ = new BehaviorSubject<Profile | null>(null);

  readonly session$ = this._session$.asObservable();
  readonly profile$ = this._profile$.asObservable();

  /** Resolves once the initial session has been determined. Guards await this. */
  readonly ready: Promise<void>;

  constructor(private readonly sb: SupabaseService) {
    this.ready = this.sb.client.auth.getSession().then(async ({ data }) => {
      this._session$.next(data.session);
      if (data.session) {
        await this.refreshProfile();
      }
    });

    this.sb.client.auth.onAuthStateChange((_event, session) => {
      this._session$.next(session);
      if (session) {
        void this.refreshProfile();
      } else {
        this._profile$.next(null);
      }
    });
  }

  get session(): AuthSession | null {
    return this._session$.value;
  }
  get profile(): Profile | null {
    return this._profile$.value;
  }
  get isAuthenticated(): boolean {
    return !!this._session$.value;
  }
  get role(): UserRole | null {
    return this._profile$.value?.role ?? null;
  }
  get userId(): string | null {
    return this._session$.value?.user?.id ?? null;
  }

  async signIn(email: string, password: string): Promise<void> {
    const { error } = await this.sb.client.auth.signInWithPassword({
      email,
      password
    });
    if (error) {
      throw error;
    }
    await this.refreshProfile();
  }

  async signUp(
    email: string,
    password: string,
    fullName: string
  ): Promise<{ needsConfirmation: boolean }> {
    const { data, error } = await this.sb.client.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: fullName },
        emailRedirectTo: `${redirectBase()}/auth/login`
      }
    });
    if (error) {
      throw error;
    }

    // The DB trigger `handle_new_user` creates the profile row. If a session is
    // already active (email confirmation disabled) we make sure the name is set.
    if (data.session && data.user) {
      try {
        await this.sb.client
          .from('profiles')
          .update({ full_name: fullName, email })
          .eq('id', data.user.id);
        await this.refreshProfile();
      } catch (e) {
        console.warn('profile post-signup update skipped', e);
      }
    }

    return { needsConfirmation: !data.session };
  }

  /**
   * Envía el correo de restablecimiento. Supabase manda un enlace de un solo
   * uso que devuelve al usuario a /auth/reset con una sesión de recuperación
   * ya iniciada (detectSessionInUrl está activo en SupabaseService).
   *
   * No distingue entre "correo existe" y "no existe": responder distinto
   * permitiría averiguar qué correos están registrados.
   */
  async sendPasswordReset(email: string): Promise<void> {
    const { error } = await this.sb.client.auth.resetPasswordForEmail(
      email.trim().toLowerCase(),
      { redirectTo: `${redirectBase()}/auth/reset` }
    );
    if (error) {
      throw error;
    }
  }

  /** Cambia la contraseña de la sesión activa (recuperación o sesión normal). */
  async updatePassword(newPassword: string): Promise<void> {
    const { error } = await this.sb.client.auth.updateUser({
      password: newPassword
    });
    if (error) {
      throw error;
    }
    await this.refreshProfile();
  }

  /**
   * Cierra la sesión en este navegador aunque no haya red.
   *
   * signOut() de supabase-js avisa primero al servidor y, si eso falla, deja la
   * sesión guardada. Por eso se borra antes: sin sesión guardada no llama al
   * servidor, sólo limpia y avisa a las demás pestañas. El aviso que invalida la
   * sesión en el servidor va al final y no se espera.
   */
  async signOut(): Promise<void> {
    const token = this.session?.access_token;
    const { auth } = this.sb.client;

    this.sb.forgetSession();
    await auth.signOut();
    this._profile$.next(null);

    if (token) {
      void auth.admin.signOut(token);
    }
  }

  async refreshProfile(): Promise<Profile | null> {
    const uid =
      this._session$.value?.user?.id ??
      (await this.sb.client.auth.getUser()).data.user?.id;
    if (!uid) {
      this._profile$.next(null);
      return null;
    }
    const { data, error } = await this.sb.client
      .from('profiles')
      .select('*')
      .eq('id', uid)
      .single();
    if (error) {
      console.warn('Could not load profile:', error.message);
      return null;
    }
    this._profile$.next(data as Profile);
    return data as Profile;
  }

  /** Convenience: the landing route to send a user to after login. */
  homeRouteForRole(role: UserRole | null): string {
    return isStaffRole(role) ? '/preparer' : '/client';
  }
}
