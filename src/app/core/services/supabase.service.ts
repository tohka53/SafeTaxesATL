import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

import { environment } from '@env/environment';

/**
 * Thin wrapper that exposes a single, shared Supabase client instance.
 * Inject this anywhere you need DB / auth / storage access.
 */
@Injectable({ providedIn: 'root' })
export class SupabaseService {
  readonly client: SupabaseClient;

  /**
   * true si la página se abrió desde el enlace del correo de contraseña. Se lee
   * antes de crear el cliente, que borra ese fragmento de la URL al procesarlo.
   */
  readonly fromRecoveryLink =
    typeof window !== 'undefined' && window.location.hash.includes('type=recovery');

  /**
   * Nombre con el que se guarda la sesión en el navegador. Es el mismo que
   * supabase-js usa por defecto: cambiarlo obligaría a todos a volver a entrar.
   */
  private readonly sessionKey =
    `sb-${new URL(environment.supabaseUrl).hostname.split('.')[0]}-auth-token`;

  constructor() {
    this.client = createClient(
      environment.supabaseUrl,
      environment.supabaseAnonKey,
      {
        auth: {
          storageKey: this.sessionKey,
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true
        }
      }
    );
  }

  /** Borra la sesión guardada en este navegador, sin pasar por el servidor. */
  forgetSession(): void {
    try {
      localStorage.removeItem(this.sessionKey);
    } catch {
      /* almacenamiento bloqueado: la sesión sólo vive en memoria */
    }
  }
}
