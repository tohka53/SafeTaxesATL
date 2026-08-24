import { AbstractControl, ValidationErrors, ValidatorFn } from '@angular/forms';

/**
 * Validadores de datos de EE. UU. usados en el intake.
 *
 * Ojo con el alcance: esto valida el FORMATO, no la existencia. Un routing
 * number puede pasar el dígito verificador y aun así no corresponder a la
 * cuenta del cliente — por eso el formulario pide además la foto del cheque
 * anulado, que es lo que el preparador realmente coteja.
 */

const digits = (v: unknown): string => String(v ?? '').replace(/\D+/g, '');

/**
 * Routing number (ABA): 9 dígitos con dígito verificador
 *   3(d1+d4+d7) + 7(d2+d5+d8) + (d3+d6+d9) ≡ 0 (mod 10)
 * Además, el primer par no puede estar en rangos no asignados (20–24, 33–79
 * y 88–99 no se emiten a instituciones de depósito).
 */
export function routingNumberValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const d = digits(control.value);
    if (!d) {
      return null; // "requerido" lo decide Validators.required
    }
    if (d.length !== 9) {
      return { routing: 'length' };
    }
    const n = d.split('').map(Number);
    const sum =
      3 * (n[0] + n[3] + n[6]) + 7 * (n[1] + n[4] + n[7]) + (n[2] + n[5] + n[8]);
    if (sum % 10 !== 0) {
      return { routing: 'checksum' };
    }
    const prefix = +d.slice(0, 2);
    const assigned =
      (prefix >= 0 && prefix <= 12) ||
      (prefix >= 21 && prefix <= 32) ||
      (prefix >= 61 && prefix <= 72) ||
      prefix === 80;
    if (!assigned) {
      return { routing: 'prefix' };
    }
    return null;
  };
}

/** Número de cuenta: sólo dígitos, entre 4 y 17 (rango que acepta el ACH). */
export function accountNumberValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const raw = String(control.value ?? '').trim();
    if (!raw) {
      return null;
    }
    if (!/^\d+$/.test(raw)) {
      return { account: 'digits' };
    }
    if (raw.length < 4 || raw.length > 17) {
      return { account: 'length' };
    }
    return null;
  };
}

/**
 * SSN / ITIN: 9 dígitos. Rechaza los combos que el SSA nunca emite
 * (000/666/9xx de área — salvo ITIN 9xx —, grupo 00, serie 0000) y los
 * repetidos tipo 111-11-1111 que suelen ser relleno de prueba.
 */
export function ssnValidator(): ValidatorFn {
  return (control: AbstractControl): ValidationErrors | null => {
    const d = digits(control.value);
    if (!d) {
      return null;
    }
    if (d.length !== 9) {
      return { ssn: 'length' };
    }
    const area = d.slice(0, 3);
    const group = d.slice(3, 5);
    const serial = d.slice(5);
    if (group === '00' || serial === '0000' || area === '000' || area === '666') {
      return { ssn: 'invalid' };
    }
    // 9xx sólo es válido como ITIN: el grupo debe caer en los rangos del IRS.
    if (area[0] === '9') {
      const g = +group;
      const itinOk =
        (g >= 50 && g <= 65) ||
        (g >= 70 && g <= 88) ||
        (g >= 90 && g <= 92) ||
        (g >= 94 && g <= 99);
      if (!itinOk) {
        return { ssn: 'invalid' };
      }
    }
    if (/^(\d)\1{8}$/.test(d)) {
      return { ssn: 'invalid' };
    }
    return null;
  };
}

/** Formatea 123456789 → 123-45-6789 (para mostrar, no para guardar). */
export function formatSsn(value: unknown): string {
  const d = digits(value).slice(0, 9);
  if (d.length <= 3) {
    return d;
  }
  if (d.length <= 5) {
    return `${d.slice(0, 3)}-${d.slice(3)}`;
  }
  return `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}`;
}
