import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { authGuard } from '@core/guards/auth.guard';
import { guestGuard, recoveryLinkGuard } from '@core/guards/guest.guard';
import { ShellComponent } from '@shared/components/shell/shell.component';
import { LoginComponent } from './pages/login/login.component';
import { RegisterComponent } from './pages/register/register.component';
import { ForgotPasswordComponent } from './pages/forgot-password/forgot-password.component';
import { ResetPasswordComponent } from './pages/reset-password/reset-password.component';

const routes: Routes = [
  { path: '', redirectTo: 'login', pathMatch: 'full' },
  { path: 'login', component: LoginComponent, canActivate: [guestGuard] },
  { path: 'register', component: RegisterComponent, canActivate: [guestGuard] },
  { path: 'forgot', component: ForgotPasswordComponent, canActivate: [guestGuard] },
  // Sin guestGuard a propósito: al abrir el enlace del correo, Supabase ya
  // creó una sesión de recuperación, así que el usuario llega autenticado.
  { path: 'reset', component: ResetPasswordComponent, canActivate: [recoveryLinkGuard] },
  {
    path: 'password',
    component: ShellComponent,
    canActivate: [authGuard],
    children: [{ path: '', component: ResetPasswordComponent }]
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class AuthRoutingModule {}
