/**
 * PRODUCTION environment — Qualitech Professional Services (Boston, MA).
 *
 * The anon (public) key is safe to ship to the browser — Row Level Security
 * (see supabase/schema.sql) is what protects the data.  NEVER put the
 * service_role key in this file.
 *
 * MULTI-LOCATION: everything under `brand*` and `business` is the only thing
 * you need to change to deploy a new, differently-branded version of this
 * same app for another tax office / location. No component hardcodes a
 * business name, address, phone or schedule.
 */
export const environment = {
  production: true,

  // ---- Supabase ----
  // Proyecto reutilizado de SafeTaxes (decisión del 2026-08-24). Migraciones a
  // correr en su SQL Editor: supabase/setup-qualitech-en-safetaxes.sql y luego
  // supabase/migration-form-submissions.sql.
  supabaseUrl: 'https://ncjicryfnutglupcgpqt.supabase.co',
  // Publishable key — safe in the browser ONLY because RLS is enabled
  // (see supabase/schema.sql). Never put the sb_secret_... key here.
  supabaseAnonKey: 'sb_publishable_z0UV5AV6laPrGw7-I5Vd5g_1Rs4bkJt',

  defaultLang: 'en',
  // Todos los formularios nuevos se envían aquí.
  contactEmail: 'qualitech@qualitechboston.com',
  // Clave de ofuscación de IDs en la URL (no es seguridad real; ver RLS).
  idKey: 'qtb-2026-k9',
  // URL pública de esta instancia. Sólo se usa como respaldo: los correos de
  // confirmación y de recuperación vuelven al origen real del navegador (ver
  // `redirectBase()` en core/services/auth.service.ts), para que el enlace
  // funcione igual desde producción, desde una preview de Vercel o en local.
  //
  // En Supabase → Authentication → URL Configuration hay que tener:
  //   Site URL      https://safetaxesatl.vercel.app
  //   Redirect URLs https://safetaxesatl.vercel.app/**
  //                 http://localhost:4200/**
  //                 https://*.vercel.app/**   (si se usan previews)
  // Si un origen no está ahí, Supabase lo ignora y manda al Site URL.
  siteUrl: 'https://safetaxesatl.vercel.app',

  // ---- Marca (edita esto por sede/versión) ----
  // Nombre legal/comercial completo: PDFs, correos, pie de página.
  brandName: 'Qualitech Professional Services',
  // Versión corta para la barra de navegación y espacios estrechos.
  brandShortName: 'Qualitech',
  // Iniciales del logo (badge cuadrado).
  brandInitials: 'QT',
  // Prefijo para nombres de archivo descargados (sin espacios/acentos).
  brandSlug: 'Qualitech',

  // ---- Datos del negocio (landing, contacto, footer) ----
  // Nada de esto está hardcodeado en los componentes: cambiar aquí cambia
  // todo el sitio público.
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
    // Cifras que se muestran en la landing ("Why choose us").
    yearsExperience: 26,
    clientsServed: 550,
    // Año que se está declarando + aviso de temporada ('' oculta la franja).
    taxYear: 2025,
    seasonOpenDate: 'January 27, 2026',
    // Protocolo del despacho: semanas de antelación con que se piden los documentos.
    documentsLeadWeeks: 2,
    // Zona horaria del despacho: decide si el chat aparece "abierto".
    chatTimezone: 'America/New_York'
  }
};
