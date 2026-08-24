import { environment } from '@env/environment';
import { ChatHours, DEFAULT_CHAT_HOURS } from './chat.model';

/**
 * Datos del despacho que se editan desde la app (admin → Datos de la empresa).
 * Se guardan en la tabla `site_settings` (una sola fila) y se cargan al
 * arrancar la aplicación. Si la consulta falla o la fila todavía no existe,
 * se usan los valores de `environment.business` — la página nunca se queda
 * sin dirección ni teléfono.
 */
export interface SiteSettings {
  // Marca
  brandName: string;
  brandShortName: string;
  brandInitials: string;

  // Contacto
  addressLine1: string;
  addressLine2: string;
  mapQuery: string;
  phone: string;
  phoneHref: string;
  fax: string;
  email: string;
  whatsappNumber: string;
  messengerUrl: string;
  marketingSite: string;

  // Horario
  hoursWeekdays: string;
  hoursSaturday: string;
  hoursSunday: string;

  // Cifras de la landing
  yearsExperience: number;
  clientsServed: number;

  // Temporada de impuestos
  /** Año que se está declarando (2025 = declaraciones presentadas en 2026). */
  taxYear: number;
  /** Fecha de apertura de la temporada; '' oculta la franja del inicio. */
  seasonOpenDate: string;
  /** Semanas de antelación con que se piden los documentos. */
  documentsLeadWeeks: number;

  // Chat
  /** false oculta la burbuja de chat en todo el sitio. */
  chatEnabled: boolean;
  /** Zona horaria del despacho: decide si el chat está "abierto" ahora. */
  chatTimezone: string;
  /** Franja de atención por día; null = cerrado. */
  chatHours: ChatHours;
}

/** Valores de respaldo: los de environment.ts. */
export const FALLBACK_SITE_SETTINGS: SiteSettings = {
  brandName: environment.brandName,
  brandShortName: environment.brandShortName,
  brandInitials: environment.brandInitials,

  addressLine1: environment.business.addressLine1,
  addressLine2: environment.business.addressLine2,
  mapQuery: environment.business.mapQuery,
  phone: environment.business.phone,
  phoneHref: environment.business.phoneHref,
  fax: environment.business.fax,
  email: environment.business.email,
  whatsappNumber: environment.business.whatsappNumber,
  messengerUrl: environment.business.messengerUrl,
  marketingSite: environment.business.marketingSite,

  hoursWeekdays: environment.business.hoursWeekdays,
  hoursSaturday: environment.business.hoursSaturday,
  hoursSunday: '',

  yearsExperience: environment.business.yearsExperience,
  clientsServed: environment.business.clientsServed,

  taxYear: environment.business.taxYear,
  seasonOpenDate: environment.business.seasonOpenDate,
  documentsLeadWeeks: environment.business.documentsLeadWeeks,

  chatEnabled: true,
  chatTimezone: environment.business.chatTimezone,
  chatHours: DEFAULT_CHAT_HOURS
};

/** Fila de `site_settings` (snake_case) → modelo del front. */
export function siteSettingsFromRow(row: Record<string, any> | null): SiteSettings {
  if (!row) {
    return { ...FALLBACK_SITE_SETTINGS };
  }
  const f = FALLBACK_SITE_SETTINGS;
  const str = (v: any, d: string) => (v === null || v === undefined ? d : String(v));
  const num = (v: any, d: number) => (v === null || v === undefined || isNaN(+v) ? d : +v);
  return {
    brandName: str(row['brand_name'], f.brandName),
    brandShortName: str(row['brand_short_name'], f.brandShortName),
    brandInitials: str(row['brand_initials'], f.brandInitials),
    addressLine1: str(row['address_line1'], f.addressLine1),
    addressLine2: str(row['address_line2'], f.addressLine2),
    mapQuery: str(row['map_query'], f.mapQuery),
    phone: str(row['phone'], f.phone),
    phoneHref: str(row['phone_href'], f.phoneHref),
    fax: str(row['fax'], f.fax),
    email: str(row['email'], f.email),
    whatsappNumber: str(row['whatsapp_number'], f.whatsappNumber),
    messengerUrl: str(row['messenger_url'], f.messengerUrl),
    marketingSite: str(row['marketing_site'], f.marketingSite),
    hoursWeekdays: str(row['hours_weekdays'], f.hoursWeekdays),
    hoursSaturday: str(row['hours_saturday'], f.hoursSaturday),
    hoursSunday: str(row['hours_sunday'], f.hoursSunday),
    yearsExperience: num(row['years_experience'], f.yearsExperience),
    clientsServed: num(row['clients_served'], f.clientsServed),
    taxYear: num(row['tax_year'], f.taxYear),
    seasonOpenDate: str(row['season_open_date'], f.seasonOpenDate),
    documentsLeadWeeks: num(row['documents_lead_weeks'], f.documentsLeadWeeks),
    chatEnabled: row['chat_enabled'] === undefined || row['chat_enabled'] === null
      ? f.chatEnabled
      : !!row['chat_enabled'],
    chatTimezone: str(row['chat_timezone'], f.chatTimezone),
    chatHours: (row['chat_hours'] as ChatHours) ?? f.chatHours
  };
}

/** Modelo del front → fila de `site_settings`. */
export function siteSettingsToRow(s: SiteSettings): Record<string, any> {
  return {
    brand_name: s.brandName,
    brand_short_name: s.brandShortName,
    brand_initials: s.brandInitials,
    address_line1: s.addressLine1,
    address_line2: s.addressLine2,
    map_query: s.mapQuery,
    phone: s.phone,
    phone_href: s.phoneHref,
    fax: s.fax,
    email: s.email,
    whatsapp_number: s.whatsappNumber,
    messenger_url: s.messengerUrl,
    marketing_site: s.marketingSite,
    hours_weekdays: s.hoursWeekdays,
    hours_saturday: s.hoursSaturday,
    hours_sunday: s.hoursSunday,
    years_experience: s.yearsExperience,
    clients_served: s.clientsServed,
    tax_year: s.taxYear,
    season_open_date: s.seasonOpenDate,
    documents_lead_weeks: s.documentsLeadWeeks,
    chat_enabled: s.chatEnabled,
    chat_timezone: s.chatTimezone,
    chat_hours: s.chatHours
  };
}
