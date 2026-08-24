/**
 * Las direcciones cortas que el despacho lleva años repartiendo.
 *
 * Antes vivían en formsqualitechboston.vercel.app. Están impresas en papelería,
 * en códigos QR, en firmas de correo y en chats de WhatsApp que ya no podemos
 * corregir, así que las conservamos tal cual y las servimos desde el sistema:
 * lo que se rellena aquí queda guardado, no acaba en un PDF suelto.
 *
 * Esta lista es la única fuente de verdad: `landing-routing.module.ts` genera
 * las rutas a partir de ella. `formType` tiene que coincidir con el id en
 * `form_definitions` (ver supabase/migration-qualitech-forms.sql).
 */
export interface LegacyFormRoute {
  /** Ruta sin la barra inicial, tal como estaba en el sitio viejo. */
  slug: string;
  /** Id del formulario en form_definitions, o 'client_profile' para el intake. */
  formType: string;
  /** Sólo el intake venía duplicado por idioma; el resto respeta el del visitante. */
  lang?: 'en' | 'es';
}

export const LEGACY_FORM_ROUTES: LegacyFormRoute[] = [
  { slug: 'formsc', formType: 'schedule_c' },
  { slug: 'formprode', formType: 'real_estate' },
  { slug: 'formbink', formType: 'business_intake' },
  { slug: 'formcare', formType: 'daycare' },
  { slug: 'formemp', formType: 'employee' },
  { slug: 'formcpay', formType: 'payroll' },
  { slug: 'formen', formType: 'client_profile', lang: 'en' },
  { slug: 'formispa', formType: 'client_profile', lang: 'es' }
];
