/**
 * DEVELOPMENT environment (used by `ng serve`).
 * Debe tener EXACTAMENTE la misma forma que environment.ts — Angular
 * reemplaza un archivo por el otro al compilar.
 */
export const environment = {
  production: false,

  // TODO(qualitech): valores del proyecto Supabase de desarrollo.
  supabaseUrl: 'https://ncjicryfnutglupcgpqt.supabase.co',
  supabaseAnonKey: 'sb_publishable_z0UV5AV6laPrGw7-I5Vd5g_1Rs4bkJt',

  defaultLang: 'en',
  // En desarrollo conviene apuntar los envíos a un buzón propio.
  contactEmail: 'mecg1994@gmail.com',
  idKey: 'qtb-2026-k9',
  siteUrl: 'http://localhost:4200',

  // ---- Marca ----
  brandName: 'Qualitech Professional Services',
  brandShortName: 'Qualitech',
  brandInitials: 'QT',
  brandSlug: 'Qualitech',

  // ---- Datos del negocio ----
  business: {
    addressLine1: '671 Adams St, Suite #1',
    addressLine2: 'Boston, MA 02122',
    mapQuery: '671 Adams St Suite 1, Boston, MA 02122',
    phone: '(617) 288-1333',
    phoneHref: '+16172881333',
    fax: '(617) 249-1859',
    email: 'qualitech@qualitechboston.com',
    whatsappNumber: '16175124882',
    messengerUrl: 'https://m.me/qualitechtaxservices',
    marketingSite: 'https://www.qualitechboston.com',
    hoursWeekdays: '10:00 AM – 6:00 PM',
    hoursSaturday: '10:00 AM – 5:00 PM',
    yearsExperience: 26,
    clientsServed: 550,
    taxYear: 2025,
    seasonOpenDate: 'January 27, 2026',
    documentsLeadWeeks: 2,
    // Zona horaria del despacho: decide si el chat aparece "abierto".
    chatTimezone: 'America/New_York'
  }
};
