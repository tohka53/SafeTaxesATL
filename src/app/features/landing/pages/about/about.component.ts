import { Component } from '@angular/core';

import { SettingsService } from '@core/services/settings.service';

@Component({
  selector: 'app-about',
  templateUrl: './about.component.html'
})
export class AboutComponent {
  constructor(private readonly settings: SettingsService) {}

  get biz() {
    return this.settings.biz;
  }
  get brandName(): string {
    return this.settings.biz.brandName;
  }

  /**
   * Equipo del despacho. Editar aquí para añadir o quitar personas; los
   * textos de rol y descripción viven en i18n bajo about.team.<key>.
   */
  readonly team = [
    { key: 'steffani', name: 'Steffani Rubiera', img: 'assets/img/team-steffani.jpg' },
    { key: 'maria', name: 'María Hernández', img: 'assets/img/team-maria.jpg' },
    { key: 'becky', name: 'Becky Ng', img: 'assets/img/team-becky.jpg' }
  ];

  /** Fachada de la oficina, foto del cliente. */
  readonly officePhoto = 'assets/img/office-front.jpg';

  readonly values = ['detail', 'mentor', 'bilingual'];
}
