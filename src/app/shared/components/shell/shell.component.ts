import { Component } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { UserRole, isAdminRole, isStaffRole, isSuperAdminRole } from '@core/models/user-role.enum';
import { SettingsService } from '@core/services/settings.service';

/** Authenticated CRM layout: left sidebar + topbar + routed content. */
@Component({
  selector: 'app-shell',
  templateUrl: './shell.component.html'
})
export class ShellComponent {
  readonly UserRole = UserRole;
  readonly year = new Date().getFullYear();
  sidebarOpen = false;

  constructor(
    public readonly auth: AuthService,
    private readonly router: Router,
    private readonly settings: SettingsService
  ) {}

  get brandName(): string {
    return this.settings.biz.brandName;
  }
  get brandShortName(): string {
    return this.settings.biz.brandShortName;
  }

  isStaff(role: UserRole | null): boolean {
    return isStaffRole(role);
  }

  isAdmin(role: UserRole | null): boolean {
    return isAdminRole(role);
  }

  isSuperAdmin(role: UserRole | null): boolean {
    return isSuperAdminRole(role);
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    void this.router.navigate(['/']);
  }
}
