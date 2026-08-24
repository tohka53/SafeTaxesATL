import { Component, OnInit } from '@angular/core';

import { AdminUserService } from '@core/services/admin-user.service';
import { AuthService } from '@core/services/auth.service';
import { Profile } from '@core/models/profile.model';
import { UserRole, isSuperAdminRole } from '@core/models/user-role.enum';

/**
 * Gestión de usuarios (super admin).
 *
 * La UI esconde los controles a quien no es super admin, pero la regla real
 * está en la base: el trigger `guard_role_change` rechaza el cambio de rol si
 * quien lo intenta no es super_admin. Si alguien llamara a la API por su
 * cuenta, la base lo frena igual.
 */
@Component({
  selector: 'app-users',
  templateUrl: './users.component.html'
})
export class UsersComponent implements OnInit {
  readonly roles: UserRole[] = [
    UserRole.Client,
    UserRole.Preparer,
    UserRole.Admin,
    UserRole.SuperAdmin
  ];

  users: Profile[] = [];
  loading = true;
  error: string | null = null;
  notice: string | null = null;
  busyId: string | null = null;
  search = '';

  // Alta por invitación
  inviteOpen = false;
  inviteEmail = '';
  inviteName = '';
  inviteRole: UserRole = UserRole.Preparer;
  inviting = false;
  inviteUnavailable = false;

  constructor(
    private readonly svc: AdminUserService,
    private readonly auth: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  get isSuperAdmin(): boolean {
    return isSuperAdminRole(this.auth.role);
  }

  get myId(): string | null {
    return this.auth.userId;
  }

  get filtered(): Profile[] {
    const q = this.search.trim().toLowerCase();
    if (!q) {
      return this.users;
    }
    return this.users.filter((u) =>
      `${u.email} ${u.full_name ?? ''} ${u.role}`.toLowerCase().includes(q)
    );
  }

  private async reload(): Promise<void> {
    this.loading = true;
    try {
      this.users = await this.svc.list();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.loading = false;
    }
  }

  async changeRole(user: Profile, role: UserRole): Promise<void> {
    if (role === user.role) {
      return;
    }
    this.busyId = user.id;
    this.error = null;
    this.notice = null;
    try {
      const updated = await this.svc.setRole(user.id, role);
      Object.assign(user, updated);
      this.notice = 'roleChanged';
    } catch (e: any) {
      this.error = String(e?.message ?? e);
      await this.reload(); // deshace el select si la base rechazó el cambio
    } finally {
      this.busyId = null;
    }
  }

  async toggleActive(user: Profile): Promise<void> {
    this.busyId = user.id;
    this.error = null;
    try {
      const updated = await this.svc.setActive(user.id, !(user.is_active ?? true));
      Object.assign(user, updated);
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.busyId = null;
    }
  }

  async invite(): Promise<void> {
    const email = this.inviteEmail.trim();
    if (!email) {
      return;
    }
    this.inviting = true;
    this.error = null;
    this.notice = null;
    this.inviteUnavailable = false;
    const res = await this.svc.invite(email, this.inviteRole, this.inviteName.trim());
    this.inviting = false;
    if (res.ok) {
      this.notice = 'invited';
      this.inviteEmail = '';
      this.inviteName = '';
      this.inviteOpen = false;
      await this.reload();
      return;
    }
    if (res.reason === 'not-deployed') {
      this.inviteUnavailable = true;
    } else {
      this.error = res.message ?? 'error';
    }
  }
}
