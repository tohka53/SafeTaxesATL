import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { ShellComponent } from '@shared/components/shell/shell.component';
import { roleGuard } from '@core/guards/role.guard';
import { ADMIN_ROLES } from '@core/models/user-role.enum';
import { ClientsComponent } from './pages/clients/clients.component';
import { ClientDetailComponent } from './pages/client-detail/client-detail.component';
import { LeadsComponent } from './pages/leads/leads.component';
import { ContactsComponent } from './pages/contacts/contacts.component';
import { BillingComponent } from './pages/billing/billing.component';
import { TemplatesComponent } from './pages/templates/templates.component';
import { FormBuilderComponent } from './pages/form-builder/form-builder.component';
import { SettingsComponent } from './pages/settings/settings.component';
import { ReviewsComponent } from './pages/reviews/reviews.component';
import { UsersComponent } from './pages/users/users.component';
import { ChatComponent } from './pages/chat/chat.component';
import { ChatKbComponent } from './pages/chat-kb/chat-kb.component';

const routes: Routes = [
  {
    path: '',
    component: ShellComponent,
    children: [
      { path: '', component: ClientsComponent },
      { path: 'contacts', component: ContactsComponent },
      { path: 'billing', component: BillingComponent },
      { path: 'templates', component: TemplatesComponent },
      { path: 'form-builder', component: FormBuilderComponent },
      {
        path: 'leads',
        component: LeadsComponent,
        canActivate: [roleGuard],
        data: { roles: ADMIN_ROLES } // formularios externos: admin y super admin
      },
      {
        path: 'settings',
        component: SettingsComponent,
        canActivate: [roleGuard],
        data: { roles: ADMIN_ROLES } // datos de la empresa
      },
      {
        path: 'reviews',
        component: ReviewsComponent,
        canActivate: [roleGuard],
        data: { roles: ADMIN_ROLES } // comentarios de la landing
      },
      {
        path: 'users',
        component: UsersComponent,
        canActivate: [roleGuard],
        // El admin puede consultar la lista; sólo el super admin cambia roles
        // (lo impone el trigger de la base, no sólo la UI).
        data: { roles: ADMIN_ROLES }
      },
      // La bandeja la atiende cualquiera del staff; la base de conocimiento
      // sólo admin, porque es contenido que sale publicado.
      { path: 'chat', component: ChatComponent },
      {
        path: 'chat-kb',
        component: ChatKbComponent,
        canActivate: [roleGuard],
        data: { roles: ADMIN_ROLES }
      },
      { path: 'clients/:id', component: ClientDetailComponent }
    ]
  }
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class PreparerRoutingModule {}
