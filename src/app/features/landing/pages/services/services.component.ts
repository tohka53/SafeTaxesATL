import { Component } from '@angular/core';

import { SettingsService } from '@core/services/settings.service';

/**
 * Detalle de los 4 servicios del despacho. Los anclas (`id`) coinciden con
 * los fragmentos que enlaza la landing (/services#payroll, etc.).
 * `forms` lista los ids de form_definitions que aplican a cada servicio, para
 * llevar al cliente directo al formulario correcto.
 */
@Component({
  selector: 'app-services',
  templateUrl: './services.component.html'
})
export class ServicesComponent {
  constructor(private readonly settings: SettingsService) {}

  get biz() {
    return this.settings.biz;
  }

  readonly services = [
    {
      key: 'taxes',
      img: 'assets/img/service-taxes.jpg',
      points: ['personal', 'business', 'efile'],
      forms: [
        { id: 'client_profile', labelKey: 'services.form.intake' },
        { id: 'schedule_c', labelKey: 'services.form.scheduleC' },
        { id: 'real_estate', labelKey: 'services.form.realEstate' },
        { id: 'daycare', labelKey: 'services.form.daycare' }
      ]
    },
    {
      key: 'bookkeeping',
      img: 'assets/img/service-bookkeeping.jpg',
      points: ['outsourced', 'quickbooks', 'flexible'],
      forms: [{ id: 'business_intake', labelKey: 'services.form.businessIntake' }]
    },
    {
      key: 'payroll',
      img: 'assets/img/service-payroll.jpg',
      points: ['affordable', 'onTime', 'support'],
      forms: [
        { id: 'payroll', labelKey: 'services.form.payroll' },
        { id: 'employee', labelKey: 'services.form.employee' }
      ]
    },
    {
      key: 'notary',
      img: 'assets/img/service-notary.jpg',
      points: ['onSite', 'competitive', 'spanish'],
      forms: []
    }
  ];
}
