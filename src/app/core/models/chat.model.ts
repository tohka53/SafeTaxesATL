/**
 * Chat: modelo, búsqueda en la base de conocimiento y horario de atención.
 *
 * La búsqueda corre en el navegador a propósito. La base son unas decenas de
 * entradas de lectura pública, así que se carga una vez y responder es
 * instantáneo — sin viaje al servidor por cada pregunta.
 */

export type ChatSender = 'visitor' | 'client' | 'bot' | 'staff' | 'system';
export type ChatStatus = 'bot' | 'waiting' | 'human' | 'closed';
export type ChatKind = 'public' | 'client';

export interface ChatKbEntry {
  id: string;
  category: string;
  question_es: string;
  question_en: string;
  answer_es: string;
  answer_en: string;
  keywords: string;
  is_active: boolean;
  sort_order: number;
  hit_count?: number;
}

export interface ChatMessage {
  id: string;
  conversation_id?: string;
  sender: ChatSender;
  sender_id?: string | null;
  body: string;
  kb_id?: string | null;
  created_at: string;
}

export interface ChatConversation {
  id: string;
  kind: ChatKind;
  user_id: string | null;
  visitor_token: string | null;
  visitor_name: string | null;
  visitor_email: string | null;
  visitor_phone: string | null;
  status: ChatStatus;
  lang: string;
  after_hours: boolean;
  lead_id: string | null;
  staff_unread: boolean;
  client_unread: boolean;
  last_message_at: string;
  created_at: string;
  closed_at: string | null;
}

/** Franja horaria por día; null = cerrado. */
export type ChatHours = Record<string, [string, string] | null>;

export const DEFAULT_CHAT_HOURS: ChatHours = {
  mon: ['10:00', '18:00'],
  tue: ['10:00', '18:00'],
  wed: ['10:00', '18:00'],
  thu: ['10:00', '18:00'],
  fri: ['10:00', '18:00'],
  sat: ['10:00', '17:00'],
  sun: null
};

export const CHAT_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/**
 * ¿Está abierto el despacho ahora mismo?
 *
 * Se calcula en la zona horaria del despacho, no en la del visitante: alguien
 * escribiendo desde California a las 8 AM tiene que ver "cerrado" si en Boston
 * son las 11 de la noche.
 */
export function isWithinBusinessHours(
  hours: ChatHours,
  timeZone: string,
  now: Date = new Date()
): boolean {
  let parts: Intl.DateTimeFormatPart[];
  try {
    parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(now);
  } catch {
    // Zona horaria mal escrita en los ajustes: mejor asumir cerrado y ofrecer
    // dejar recado que prometer una respuesta inmediata que no va a llegar.
    return false;
  }

  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const day = get('weekday').toLowerCase().slice(0, 3);
  // Algunos motores devuelven "24" a la medianoche.
  const hour = get('hour') === '24' ? 0 : parseInt(get('hour'), 10);
  const minute = parseInt(get('minute'), 10);
  if (isNaN(hour) || isNaN(minute)) {
    return false;
  }

  const slot = hours?.[day];
  if (!slot || slot.length !== 2) {
    return false;
  }
  const toMinutes = (hhmm: string): number => {
    const [h, m] = String(hhmm).split(':').map((n) => parseInt(n, 10));
    return isNaN(h) || isNaN(m) ? NaN : h * 60 + m;
  };
  const open = toMinutes(slot[0]);
  const close = toMinutes(slot[1]);
  if (isNaN(open) || isNaN(close)) {
    return false;
  }
  const nowMin = hour * 60 + minute;
  return nowMin >= open && nowMin < close;
}

// ------------------------------------------------------------------
// Búsqueda en la base de conocimiento
// ------------------------------------------------------------------

/** Quita acentos, signos y pasa a minúsculas para poder comparar. */
export function normalize(text: string): string {
  return (text || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Palabras que no aportan nada al emparejar (es + en). */
const STOPWORDS = new Set(
  ('de la que el en y a los se del las por un para con no una su al es lo como mas pero sus ' +
   'me si ya o este si porque esta entre cuando muy sin sobre tambien hasta hay donde quien ' +
   'desde todo nos durante uno les ni contra ese eso mi que cual cuales cuanto cuanta puedo ' +
   'quiero necesito tengo hacer the of and to in is it you that was for on are with as be at ' +
   'this have from or one had by but what all were we when your can said there use how do does ' +
   'i my me need want a an').split(' ')
);

function tokens(text: string): string[] {
  return normalize(text)
    .split(' ')
    .filter((w) => w.length > 2 && !STOPWORDS.has(w));
}

export interface KbMatch {
  entry: ChatKbEntry;
  score: number;
}

/**
 * Busca la mejor entrada para lo que escribió la persona.
 *
 * Puntúa por palabras compartidas con la pregunta (en los dos idiomas) y con
 * la lista de `keywords`, que pesan más porque el admin las eligió a mano.
 * Si nada llega al umbral devuelve null y el widget escala a una persona —
 * preferimos decir "no sé" antes que soltar una respuesta que no encaja.
 */
export function findKbMatch(
  question: string,
  entries: ChatKbEntry[],
  minScore = 2
): KbMatch | null {
  const asked = tokens(question);
  if (!asked.length) {
    return null;
  }
  const askedSet = new Set(asked);

  let best: KbMatch | null = null;
  for (const entry of entries) {
    if (entry.is_active === false) {
      continue;
    }
    const kw = new Set(normalize(entry.keywords).split(' ').filter(Boolean));
    const qt = new Set([...tokens(entry.question_es), ...tokens(entry.question_en)]);

    let score = 0;
    for (const word of askedSet) {
      if (kw.has(word)) {
        score += 2; // palabra clave puesta a mano: señal fuerte
      } else if (qt.has(word)) {
        score += 1;
      }
    }
    // Pregunta casi idéntica: que gane sin depender del conteo.
    const n = normalize(question);
    if (n && (normalize(entry.question_es) === n || normalize(entry.question_en) === n)) {
      score += 10;
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { entry, score };
    }
  }

  return best && best.score >= minScore ? best : null;
}

export function kbAnswer(entry: ChatKbEntry, lang: string): string {
  return lang === 'en'
    ? entry.answer_en || entry.answer_es
    : entry.answer_es || entry.answer_en;
}

export function kbQuestion(entry: ChatKbEntry, lang: string): string {
  return lang === 'en'
    ? entry.question_en || entry.question_es
    : entry.question_es || entry.question_en;
}

/** Token del visitante: identifica su conversación sin cuenta. */
export function newVisitorToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
