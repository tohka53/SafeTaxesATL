import { Component } from '@angular/core';

import { SettingsService } from '@core/services/settings.service';

@Component({
  selector: 'app-footer',
  templateUrl: './footer.component.html'
})
export class FooterComponent {
  readonly year = new Date().getFullYear();

  constructor(private readonly settings: SettingsService) {}

  get biz() {
    return this.settings.biz;
  }
  get brandName(): string {
    return this.settings.biz.brandName;
  }
  get brandShortName(): string {
    return this.settings.biz.brandShortName;
  }
}
