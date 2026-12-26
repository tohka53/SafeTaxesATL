import { NgModule } from '@angular/core';

import { SharedModule } from '@shared/shared.module';
import { PreparerRoutingModule } from './preparer-routing.module';
import { ClientsComponent } from './pages/clients/clients.component';
import { ClientDetailComponent } from './pages/client-detail/client-detail.component';
import { LeadsComponent } from './pages/leads/leads.component';
import { ContactsComponent } from './pages/contacts/contacts.component';
import { BillingComponent } from './pages/billing/billing.component';
import { ChargeFormComponent } from './pages/billing/charge-form/charge-form.component';
import { NoticeDialogComponent } from './pages/billing/notice-dialog/notice-dialog.component';
import { TemplatesComponent } from './pages/templates/templates.component';
import { FormBuilderComponent } from './pages/form-builder/form-builder.component';
import { SettingsComponent } from './pages/settings/settings.component';
import { ReviewsComponent } from './pages/reviews/reviews.component';
import { UsersComponent } from './pages/users/users.component';
import { ChatComponent } from './pages/chat/chat.component';
import { ChatKbComponent } from './pages/chat-kb/chat-kb.component';

@NgModule({
  declarations: [
    ClientsComponent,
    ClientDetailComponent,
    LeadsComponent,
    ContactsComponent,
    BillingComponent,
    ChargeFormComponent,
    NoticeDialogComponent,
    TemplatesComponent,
    FormBuilderComponent,
    SettingsComponent,
    ReviewsComponent,
    UsersComponent,
    ChatComponent,
    ChatKbComponent
  ],
  imports: [SharedModule, PreparerRoutingModule]
})
export class PreparerModule {}
