import { Component } from '@angular/core';

import { SettingsService } from '@core/services/settings.service';

/**
 * Privacidad y Términos de uso.
 *
 * IMPORTANTE: el texto de i18n (`legal.*`) reproduce la política publicada
 * por el despacho en su sitio. Antes de salir a producción conviene que el
 * cliente revise/valide la redacción final con su asesor legal.
 */
@Component({
  selector: 'app-privacy',
  templateUrl: './privacy.component.html'
})
export class PrivacyComponent {
  constructor(private readonly settings: SettingsService) {}

  get biz() {
    return this.settings.biz;
  }
  get brandName(): string {
    return this.settings.biz.brandName;
  }

  readonly privacySections = ['collect', 'use', 'security', 'sharing', 'retention'];
  readonly termsSections = ['acceptance', 'use', 'misuse', 'liability', 'thirdParty', 'changes'];
}
