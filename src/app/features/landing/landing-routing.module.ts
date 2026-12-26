import { NgModule } from '@angular/core';
import { RouterModule, Routes } from '@angular/router';

import { publicSiteGuard } from '@core/guards/guest.guard';
import { HomeComponent } from './pages/home/home.component';
import { AboutComponent } from './pages/about/about.component';
import { ServicesComponent } from './pages/services/services.component';
import { PrivacyComponent } from './pages/privacy/privacy.component';
import { ContactComponent } from './pages/contact/contact.component';
import { IntakeComponent } from './pages/intake/intake.component';
import { PublicFormComponent } from './pages/public-form/public-form.component';
import { LEGACY_FORM_ROUTES } from './legacy-form-routes';

const routes: Routes = [
  { path: '', component: HomeComponent, canActivate: [publicSiteGuard] },
  { path: 'about', component: AboutComponent, canActivate: [publicSiteGuard] },
  { path: 'services', component: ServicesComponent, canActivate: [publicSiteGuard] },
  { path: 'privacy', component: PrivacyComponent },
  { path: 'contact', component: ContactComponent, canActivate: [publicSiteGuard] },
  { path: 'formulario', component: IntakeComponent, canActivate: [publicSiteGuard] },
  { path: 'formulario/:type', component: PublicFormComponent },
  // Alias en inglés — el sitio de marketing del cliente usa /forms.
  { path: 'forms', redirectTo: 'formulario', pathMatch: 'full' },
  { path: 'forms/:type', redirectTo: 'formulario/:type' },

  // El sitio viejo tenía su portada en /home.
  { path: 'home', redirectTo: '', pathMatch: 'full' },

  // Las direcciones cortas de siempre (/formsc, /formispa…). Al final, para
  // que no le ganen a ninguna ruta real de arriba.
  ...LEGACY_FORM_ROUTES.map((r) => ({
    path: r.slug,
    component: PublicFormComponent,
    data: { formType: r.formType, forceLang: r.lang, legacySlug: r.slug }
  }))
];

@NgModule({
  imports: [RouterModule.forChild(routes)],
  exports: [RouterModule]
})
export class LandingRoutingModule {}
