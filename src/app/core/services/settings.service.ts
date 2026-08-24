import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

import { SupabaseService } from './supabase.service';
import {
  FALLBACK_SITE_SETTINGS,
  SiteSettings,
  siteSettingsFromRow,
  siteSettingsToRow
} from '@core/models/site-settings.model';

/**
 * Datos del despacho (dirección, teléfono, horario, año fiscal…).
 *
 * Se cargan una sola vez al arrancar la app (APP_INITIALIZER en app.module) y
 * quedan disponibles de forma síncrona en `settings.biz`, para que las
 * plantillas no tengan que lidiar con observables. Si Supabase no responde o
 * la fila no existe todavía, `biz` conserva los valores de environment.ts.
 */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly table = 'site_settings';
  private _biz: SiteSettings = { ...FALLBACK_SITE_SETTINGS };
  private readonly _biz$ = new BehaviorSubject<SiteSettings>(this._biz);

  /** Emite cada vez que se guardan cambios desde el panel de administración. */
  readonly biz$ = this._biz$.asObservable();
  /** true si los datos vienen de la base; false si son los de environment.ts. */
  loadedFromDb = false;

  constructor(private readonly sb: SupabaseService) {}

  get biz(): SiteSettings {
    return this._biz;
  }

  /**
   * Llamado por APP_INITIALIZER, así que NUNCA debe lanzar ni colgarse: si la
   * red se queda esperando, Angular no arranca y el visitante ve una página en
   * blanco. Por eso la consulta corre contra un reloj: pasado poco más de un segundo
   * seguimos con los valores de environment.ts y, si la respuesta llega
   * después, se aplica igual (el `biz$` avisa a quien esté escuchando).
   */
  async load(timeoutMs = 1200): Promise<void> {
    const query = this.fetchSettings();
    const timeout = new Promise<void>((resolve) => setTimeout(resolve, timeoutMs));
    await Promise.race([query, timeout]);
  }

  private async fetchSettings(): Promise<void> {
    try {
      const { data, error } = await this.sb.client
        .from(this.table)
        .select('*')
        .eq('id', 1)
        .maybeSingle();
      if (error) {
        throw error;
      }
      if (data) {
        this._biz = siteSettingsFromRow(data);
        this.loadedFromDb = true;
        this._biz$.next(this._biz);
      }
    } catch (e) {
      // Sin conexión, sin tabla o sin fila → nos quedamos con environment.ts.
      console.warn('site_settings: usando valores de environment', e);
    }
  }

  /** Guarda (admin) y actualiza la copia en memoria de toda la app. */
  async save(next: SiteSettings): Promise<SiteSettings> {
    const { data, error } = await this.sb.client
      .from(this.table)
      .update(siteSettingsToRow(next))
      .eq('id', 1)
      .select('*')
      .single();
    if (error) {
      throw error;
    }
    this._biz = siteSettingsFromRow(data);
    this.loadedFromDb = true;
    this._biz$.next(this._biz);
    return this._biz;
  }
}

/** Factory para el APP_INITIALIZER. */
export function loadSiteSettings(settings: SettingsService): () => Promise<void> {
  return () => settings.load();
}
