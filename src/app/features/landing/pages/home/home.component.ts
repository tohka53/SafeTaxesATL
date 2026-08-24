import { Component, OnInit } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { SettingsService } from '@core/services/settings.service';
import { ReviewService } from '@core/services/review.service';
import { reviewText, SiteReview } from '@core/models/site-review.model';

/**
 * Landing pública. Todo el texto vive en assets/i18n/{en,es}.json, los datos
 * del despacho en la tabla `site_settings` (con respaldo en environment) y las
 * reseñas en `site_reviews` — la plantilla no hardcodea nada del cliente.
 */
@Component({
  selector: 'app-home',
  templateUrl: './home.component.html'
})
export class HomeComponent implements OnInit {
  constructor(
    private readonly settings: SettingsService,
    private readonly reviewSvc: ReviewService,
    private readonly translate: TranslateService
  ) {}

  get biz() {
    return this.settings.biz;
  }
  get brandName(): string {
    return this.settings.biz.brandName;
  }

  /**
   * Los 4 servicios del despacho. `key` apunta a landing.svc.<key>.* en i18n;
   * las fotos son las del sitio del cliente, en src/assets/img.
   */
  readonly services = [
    { key: 'taxes', anchor: 'taxes', img: 'assets/img/service-taxes.jpg' },
    { key: 'bookkeeping', anchor: 'bookkeeping', img: 'assets/img/service-bookkeeping.jpg' },
    { key: 'payroll', anchor: 'payroll', img: 'assets/img/service-payroll.jpg' },
    { key: 'notary', anchor: 'notary', img: 'assets/img/service-notary.jpg' }
  ];

  /** "Why choose us" — 6 razones. */
  readonly reasons = ['experience', 'fees', 'clients', 'rules', 'lowest', 'returns'];

  /** Protocolo de atención, en 4 pasos. */
  readonly steps = ['step1', 'step2', 'step3', 'step4'];

  /** Formas aceptadas para hacernos llegar los documentos. */
  readonly deliveryMethods = [
    { key: 'inPerson', icon: '🏢' },
    { key: 'email', icon: '✉️' },
    { key: 'fax', icon: '📠' },
    { key: 'mail', icon: '📮' }
  ];

  /** Enlaces del IRS que el despacho recomienda a sus clientes. */
  readonly irsLinks = [
    { key: 'rebate', url: 'https://www.irs.gov/newsroom/recovery-rebate-credit' },
    { key: 'news', url: 'https://www.irs.gov/newsroom' },
    { key: 'scams', url: 'https://www.irs.gov/newsroom/tax-scams-consumer-alerts' }
  ];

  /**
   * Reseñas administradas desde el panel. Mientras no haya ninguna en la base
   * (o si la consulta falla) se muestran las que venían del sitio del cliente,
   * que viven en i18n bajo landing.reviews.*.
   */
  dbReviews: SiteReview[] = [];
  readonly fallbackReviews = ['r1', 'r2', 'r3', 'r4', 'r5', 'r6'];

  /** Foto de la fachada del despacho (tarjeta del hero). */
  readonly officePhoto = 'assets/img/office-front.jpg';

  async ngOnInit(): Promise<void> {
    this.dbReviews = await this.reviewSvc.listPublished();
  }

  get useDbReviews(): boolean {
    return this.dbReviews.length > 0;
  }

  text(r: SiteReview): string {
    return reviewText(r, this.translate.currentLang || 'en');
  }

  initial(name: string): string {
    return (name || '?').trim().charAt(0);
  }

  stars(rating: number): string {
    return '★'.repeat(Math.max(1, Math.min(5, rating || 5)));
  }
}
