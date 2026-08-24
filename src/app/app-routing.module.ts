import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { authGuard } from '@core/guards/auth.guard';
import { roleGuard } from '@core/guards/role.guard';
import { STAFF_ROLES, UserRole } from '@core/models/user-role.enum';

const routes: Routes = [
  {
    path: '',
    loadChildren: () =>
      import('./features/landing/landing.module').then((m) => m.LandingModule)
  },
  {
    path: 'auth',
    loadChildren: () =>
      import('./features/auth/auth.module').then((m) => m.AuthModule)
  },
  {
    path: 'client',
    canActivate: [authGuard, roleGuard],
    // STAFF_ROLES en vez de listar los roles a mano: al añadir super_admin se
    // olvidó actualizar estas listas y el super admin se quedaba fuera de su
    // propio sistema.
    data: { roles: [UserRole.Client, ...STAFF_ROLES] },
    loadChildren: () =>
      import('./features/client/client.module').then((m) => m.ClientModule)
  },
  {
    path: 'preparer',
    canActivate: [authGuard, roleGuard],
    data: { roles: STAFF_ROLES },
    loadChildren: () =>
      import('./features/preparer/preparer.module').then((m) => m.PreparerModule)
  },
  { path: '**', redirectTo: '' }
];

@NgModule({
  imports: [RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'top',
      // /services#payroll y demás anclas de la landing.
      anchorScrolling: 'enabled'
    })],
  exports: [RouterModule]
})
export class AppRoutingModule {}
