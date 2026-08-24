import { Component } from '@angular/core';
import { Router } from '@angular/router';

import { AuthService } from '@core/services/auth.service';
import { UserRole, isStaffRole } from '@core/models/user-role.enum';
import { SettingsService } from '@core/services/settings.service';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html'
})
export class NavbarComponent {
  readonly UserRole = UserRole;
  mobileOpen = false;

  constructor(
    public readonly auth: AuthService,
    private readonly router: Router,
    private readonly settings: SettingsService
  ) {}

  /** Datos del despacho: base de datos con respaldo en environment.ts. */
  get biz() {
    return this.settings.biz;
  }
  get brandName(): string {
    return this.settings.biz.brandName;
  }

  isStaff(role: UserRole | null): boolean {
    return isStaffRole(role);
  }

  async logout(): Promise<void> {
    await this.auth.signOut();
    this.mobileOpen = false;
    void this.router.navigate(['/']);
  }
}
