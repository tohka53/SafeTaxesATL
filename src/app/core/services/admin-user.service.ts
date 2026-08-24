import { Injectable } from '@angular/core';

import { SupabaseService } from './supabase.service';
import { Profile } from '@core/models/profile.model';
import { UserRole } from '@core/models/user-role.enum';

/**
 * Gestión de usuarios (super admin).
 *
 * Cambiar rol y activar/desactivar se hacen contra `profiles` con la llave
 * pública: RLS deja escribir sólo al staff y, además, un trigger en la base
 * (`guard_role_change`) impide que alguien que no sea super_admin cambie
 * roles. Es decir, la regla se aplica en el servidor, no sólo en la UI.
 *
 * CREAR y BORRAR cuentas de auth no se puede hacer desde el navegador — eso
 * exige la service_role key, que jamás debe viajar al front. Para eso está la
 * Edge Function `admin-users` (supabase/functions/admin-users): si no está
 * desplegada, la pantalla lo indica y el alta se hace por registro normal.
 */
@Injectable({ providedIn: 'root' })
export class AdminUserService {
  private readonly table = 'profiles';

  constructor(private readonly sb: SupabaseService) {}

  async list(): Promise<Profile[]> {
    const { data, error } = await this.sb.client
      .from(this.table)
      .select('*')
      .order('role', { ascending: true })
      .order('email', { ascending: true });
    if (error) {
      throw error;
    }
    return (data ?? []) as Profile[];
  }

  async setRole(userId: string, role: UserRole): Promise<Profile> {
    const { data, error } = await this.sb.client
      .from(this.table)
      .update({ role })
      .eq('id', userId)
      .select('*')
      .single();
    if (error) {
      throw error;
    }
    return data as Profile;
  }

  async setActive(userId: string, isActive: boolean): Promise<Profile> {
    const { data, error } = await this.sb.client
      .from(this.table)
      .update({ is_active: isActive })
      .eq('id', userId)
      .select('*')
      .single();
    if (error) {
      throw error;
    }
    return data as Profile;
  }

  /**
   * Invita a un usuario nuevo a través de la Edge Function `admin-users`.
   * Devuelve `{ ok: false, reason: 'not-deployed' }` si la función no existe,
   * para que la pantalla pueda explicar el siguiente paso en vez de fallar.
   */
  async invite(
    email: string,
    role: UserRole,
    fullName: string
  ): Promise<{ ok: boolean; reason?: string; message?: string }> {
    try {
      const { data, error } = await this.sb.client.functions.invoke('admin-users', {
        body: { action: 'invite', email, role, full_name: fullName }
      });
      if (error) {
        const msg = String(error.message || error);
        if (/not found|404/i.test(msg)) {
          return { ok: false, reason: 'not-deployed', message: msg };
        }
        return { ok: false, reason: 'error', message: msg };
      }
      return { ok: true, message: (data as any)?.message };
    } catch (e: any) {
      return { ok: false, reason: 'error', message: String(e?.message ?? e) };
    }
  }
}
