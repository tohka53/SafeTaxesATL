import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { TranslateService } from '@ngx-translate/core';

import { CLIENT_PROFILE_FORM_DEF, FormDef } from '@core/models/form-def.model';
import { FormDefService } from '@core/services/form-def.service';
import { SettingsService } from '@core/services/settings.service';

/**
 * Catálogo público de formularios — los mismos tipos que usa el CRM, así que
 * lo que el cliente llena desde aquí queda guardado en el sistema (no es un
 * PDF suelto). Se agrupan como en el sitio del despacho: impuestos y nómina.
 */
@Component({
  selector: 'app-intake',
  templateUrl: './intake.component.html'
})
export class IntakeComponent implements OnInit {
  /** Ids que pertenecen al bloque de nómina; el resto va en impuestos. */
  private static readonly PAYROLL_IDS = ['employee', 'payroll'];

  defs: FormDef[] = [CLIENT_PROFILE_FORM_DEF];

  constructor(
    private readonly router: Router,
    private readonly formDefs: FormDefService,
    private readonly settings: SettingsService,
    public readonly translate: TranslateService
  ) {}

  get biz() {
    return this.settings.biz;
  }

  async ngOnInit(): Promise<void> {
    try {
      const dynamicDefs = await this.formDefs.list();
      this.defs = [CLIENT_PROFILE_FORM_DEF, ...dynamicDefs];
    } catch (e) {
      console.warn('intake defs load', e);
    }
  }

  get taxForms(): FormDef[] {
    return this.defs.filter((d) => !IntakeComponent.PAYROLL_IDS.includes(d.id));
  }

  get payrollForms(): FormDef[] {
    return this.defs.filter((d) => IntakeComponent.PAYROLL_IDS.includes(d.id));
  }

  label(d: FormDef): string {
    return (this.translate.currentLang || 'en') === 'en' ? d.en : d.es;
  }

  open(d: FormDef): void {
    void this.router.navigate(['/formulario', d.id]);
  }
}
