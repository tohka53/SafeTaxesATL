import { NgModule } from '@angular/core';

import { SharedModule } from '@shared/shared.module';
import { PreparerRoutingModule } from './preparer-routing.module';
import { ClientsComponent } from './pages/clients/clients.component';
import { ClientDetailComponent } from './pages/client-detail/client-detail.component';
import { LeadsComponent } from './pages/leads/leads.component';
import { ContactsComponent } from './pages/contacts/contacts.component';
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
