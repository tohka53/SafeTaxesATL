import { Component, OnInit } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, NavigationError, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { initFlowbite } from 'flowbite';

import { environment } from '@env/environment';
import { AuthService } from '@core/services/auth.service';
import { SettingsService } from '@core/services/settings.service';

/** Rutas que se ven dentro del CRM: con barra lateral y sin menú público. */
const CRM_PATHS = ['/client', '/preparer', '/auth/password'];

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit {
  /**
   * Qué rodea a la pantalla. Arranca en 'loading' para que quien ya tiene sesión
   * no vea parpadear el menú público mientras se comprueba quién es.
   */
  chrome: 'loading' | 'public' | 'crm' = 'loading';

  constructor(
    private readonly translate: TranslateService,
    private readonly router: Router,
    private readonly title: Title,
    private readonly meta: Meta,
    private readonly settings: SettingsService,
    public readonly auth: AuthService
  ) {
    const saved =
      (typeof localStorage !== 'undefined' && localStorage.getItem('lang')) ||
      environment.defaultLang;
    this.translate.addLangs(['en', 'es']);
    this.translate.setDefaultLang('en');
    this.translate.use(saved);

    // El <html lang> tiene que seguir al idioma real de la página: de él
    // dependen el lector de pantalla, la partición de palabras y el aviso de
    // traducir del navegador. Importa sobre todo en /formispa, que existe
    // justamente para atender en español.
    this.translate.onLangChange.subscribe((e) => {
      document.documentElement.lang = e.lang;
    });
    document.documentElement.lang = this.translate.currentLang || saved;
  }

  ngOnInit(): void {
    // Brand name/tab title come from environment.brandName so a re-branded
    // deploy for another location doesn't need to touch index.html.
    // Los datos ya vienen resueltos por el APP_INITIALIZER de SettingsService.
    const biz = this.settings.biz;
    this.title.setTitle(biz.brandName);
    this.meta.updateTag({
      name: 'description',
      content: `${biz.brandName} — ${biz.addressLine1}, ${biz.addressLine2}. Income taxes, bookkeeping, payroll and notary. Client portal and secure online forms.`
    });

    // Flowbite needs to re-scan the DOM for interactive widgets after each
    // client-side navigation.
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) {
        const inCrm = CRM_PATHS.some((p) => e.urlAfterRedirects.startsWith(p));
        this.chrome = inCrm ? 'crm' : 'public';
        setTimeout(() => initFlowbite(), 0);
      } else if (e instanceof NavigationError && this.chrome === 'loading') {
        this.chrome = 'public';
      }
    });
    initFlowbite();

    // Sin sesión no hay nada que comprobar: el menú sale de una vez, sin
    // esperar a que termine de descargarse la página.
    void this.auth.ready.then(() => {
      if (this.chrome === 'loading' && !this.auth.isAuthenticated) {
        this.chrome = 'public';
      }
    });
  }
}
