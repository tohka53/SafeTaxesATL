/**
 * Comentario / reseña que se muestra en la landing.
 * Los administra el staff desde admin → Comentarios; no hay envío público,
 * así que no hace falta moderación de spam.
 */
export interface SiteReview {
  id?: string;
  author: string;
  /** Opcional: "Cliente desde 2018", "Trucking LLC"… */
  role_label?: string | null;
  rating: number;
  text_en: string;
  text_es: string;
  is_published: boolean;
  sort_order: number;
  created_at?: string;
  updated_at?: string;
}

export function emptyReview(sortOrder = 0): SiteReview {
  return {
    author: '',
    role_label: '',
    rating: 5,
    text_en: '',
    text_es: '',
    is_published: true,
    sort_order: sortOrder
  };
}

/** Texto en el idioma activo, con respaldo al otro si falta uno. */
export function reviewText(r: SiteReview, lang: string): string {
  const en = (r.text_en || '').trim();
  const es = (r.text_es || '').trim();
  return lang === 'en' ? en || es : es || en;
}
