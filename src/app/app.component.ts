import { Component, OnInit } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { NavigationEnd, Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';
import { filter } from 'rxjs';
import { initFlowbite } from 'flowbite';

import { environment } from '@env/environment';
import { SettingsService } from '@core/services/settings.service';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit {
  /** True inside the authenticated CRM area (uses the sidebar shell, not the public chrome). */
  isApp = false;

  constructor(
    private readonly translate: TranslateService,
    private readonly router: Router,
    private readonly title: Title,
    private readonly meta: Meta,
    private readonly settings: SettingsService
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
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe((e) => {
        this.isApp =
          e.urlAfterRedirects.startsWith('/client') ||
          e.urlAfterRedirects.startsWith('/preparer');
        setTimeout(() => initFlowbite(), 0);
      });
    initFlowbite();
  }
}
