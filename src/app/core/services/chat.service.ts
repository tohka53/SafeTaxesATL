import { Injectable } from '@angular/core';

import { SupabaseService } from './supabase.service';
import { AuthService } from './auth.service';
import { SettingsService } from './settings.service';
import {
  ChatConversation,
  ChatKbEntry,
  ChatMessage,
  DEFAULT_CHAT_HOURS,
  isWithinBusinessHours,
  newVisitorToken
} from '@core/models/chat.model';

const TOKEN_KEY = 'qt_chat_token';
const CONV_KEY = 'qt_chat_conversation';

/**
 * Chat del sitio y del portal.
 *
 * Dos caminos según quién escribe:
 *  · Visitante anónimo → funciones RPC que exigen su `visitor_token`. No tiene
 *    permiso de lectura directa sobre las tablas (ver migration-chat.sql).
 *  · Cliente con cuenta → tablas normales; RLS lo limita a su propio hilo.
 *
 * No usamos Realtime: con el volumen de un despacho, refrescar cada pocos
 * segundos mientras el panel está abierto es suficiente y hay muchas menos
 * piezas que se puedan romper en silencio.
 */
@Injectable({ providedIn: 'root' })
export class ChatService {
  private kbCache: ChatKbEntry[] | null = null;

  constructor(
    private readonly sb: SupabaseService,
    private readonly auth: AuthService,
    private readonly settings: SettingsService
  ) {}

  // ---------------------------------------------------------------- horario

  /** ¿Hay alguien en la oficina ahora mismo? */
  get isOpenNow(): boolean {
    const s: any = this.settings.biz;
    return isWithinBusinessHours(
      s.chatHours ?? DEFAULT_CHAT_HOURS,
      s.chatTimezone ?? 'America/New_York'
    );
  }

  get chatEnabled(): boolean {
    return (this.settings.biz as any).chatEnabled !== false;
  }

  // ------------------------------------------------------------------- base

  /** Carga la base de conocimiento una sola vez por sesión. */
  async knowledgeBase(): Promise<ChatKbEntry[]> {
    if (this.kbCache) {
      return this.kbCache;
    }
    try {
      const { data, error } = await this.sb.client
        .from('chat_kb')
        .select('*')
        .eq('is_active', true)
        .order('sort_order', { ascending: true });
      if (error) {
        throw error;
      }
      this.kbCache = (data ?? []) as ChatKbEntry[];
    } catch (e) {
      console.warn('chat_kb', e);
      this.kbCache = [];
    }
    return this.kbCache;
  }

  /** Cuenta que esta entrada resolvió una duda (best effort). */
  async registerHit(kbId: string): Promise<void> {
    try {
      await this.sb.client.rpc('chat_kb_hit', { p_id: kbId });
    } catch {
      /* el contador es informativo: no vale la pena molestar al usuario */
    }
  }

  // -------------------------------------------------------- visitante anónimo

  private get token(): string {
    let t = '';
    try {
      t = localStorage.getItem(TOKEN_KEY) ?? '';
    } catch {
      /* navegación privada con almacenamiento bloqueado */
    }
    if (!t) {
      t = newVisitorToken();
      try {
        localStorage.setItem(TOKEN_KEY, t);
      } catch {
        /* seguimos en memoria durante esta carga de página */
      }
    }
    return t;
  }

  private rememberConversation(id: string): void {
    try {
      localStorage.setItem(CONV_KEY, id);
    } catch {
      /* ignorado */
    }
  }

  /** Abre o recupera la conversación de este navegador. */
  async openVisitorConversation(lang: string): Promise<string> {
    const { data, error } = await this.sb.client.rpc('chat_open', {
      p_token: this.token,
      p_lang: lang
    });
    if (error) {
      throw error;
    }
    const id = data as string;
    this.rememberConversation(id);
    return id;
  }

  async visitorThread(conversationId: string): Promise<ChatMessage[]> {
    const { data, error } = await this.sb.client.rpc('chat_thread', {
      p_token: this.token,
      p_conversation: conversationId
    });
    if (error) {
      throw error;
    }
    return (data ?? []) as ChatMessage[];
  }

  async visitorPost(
    conversationId: string,
    body: string,
    sender: 'visitor' | 'bot' | 'system' = 'visitor',
    kbId: string | null = null
  ): Promise<void> {
    const { error } = await this.sb.client.rpc('chat_post', {
      p_token: this.token,
      p_conversation: conversationId,
      p_body: body,
      p_sender: sender,
      p_kb_id: kbId
    });
    if (error) {
      throw error;
    }
  }

  /**
   * El visitante anónimo pasa a la cola sin haber dado datos todavía: así la
   * conversación aparece ya en la bandeja del despacho aunque él cierre la
   * pestaña antes de rellenar el formulario de contacto.
   */
  async visitorRequestHuman(conversationId: string, afterHours: boolean): Promise<void> {
    const { error } = await this.sb.client.rpc('chat_escalate', {
      p_token: this.token,
      p_conversation: conversationId,
      p_name: '',
      p_email: '',
      p_phone: '',
      p_after_hours: afterHours
    });
    if (error) {
      throw error;
    }
  }

  async visitorEscalate(
    conversationId: string,
    contact: { name: string; email: string; phone: string },
    afterHours: boolean
  ): Promise<void> {
    const { error } = await this.sb.client.rpc('chat_escalate', {
      p_token: this.token,
      p_conversation: conversationId,
      p_name: contact.name,
      p_email: contact.email,
      p_phone: contact.phone,
      p_after_hours: afterHours
    });
    if (error) {
      throw error;
    }
  }

  // ---------------------------------------------------------- cliente con cuenta

  /** Hilo permanente del cliente con el despacho; lo crea si no existe. */
  async openClientConversation(lang: string): Promise<ChatConversation> {
    const uid = this.auth.userId;
    if (!uid) {
      throw new Error('NO_SESSION');
    }
    const { data: existing } = await this.sb.client
      .from('chat_conversations')
      .select('*')
      .eq('user_id', uid)
      .eq('kind', 'client')
      .maybeSingle();
    if (existing) {
      return existing as ChatConversation;
    }
    const { data, error } = await this.sb.client
      .from('chat_conversations')
      .insert({ kind: 'client', user_id: uid, lang })
      .select('*')
      .single();
    if (error) {
      throw error;
    }
    return data as ChatConversation;
  }

  async messages(conversationId: string): Promise<ChatMessage[]> {
    const { data, error } = await this.sb.client
      .from('chat_messages')
      .select('*')
      .eq('conversation_id', conversationId)
      .order('created_at', { ascending: true });
    if (error) {
      throw error;
    }
    return (data ?? []) as ChatMessage[];
  }

  async post(
    conversationId: string,
    body: string,
    sender: 'client' | 'staff' | 'bot' | 'system',
    kbId: string | null = null
  ): Promise<void> {
    const { error } = await this.sb.client.from('chat_messages').insert({
      conversation_id: conversationId,
      sender,
      sender_id: this.auth.userId,
      body: body.slice(0, 4000),
      kb_id: kbId
    });
    if (error) {
      throw error;
    }
    // Marca no leído del otro lado y sube la conversación en la bandeja.
    const patch: Record<string, any> = { last_message_at: new Date().toISOString() };
    if (sender === 'client') {
      patch['staff_unread'] = true;
    }
    if (sender === 'staff') {
      patch['client_unread'] = true;
      patch['status'] = 'human';
    }
    await this.sb.client.from('chat_conversations').update(patch).eq('id', conversationId);
  }

  /** El cliente pide hablar con una persona. */
  async requestHuman(conversationId: string, afterHours: boolean): Promise<void> {
    await this.sb.client
      .from('chat_conversations')
      .update({ status: 'waiting', after_hours: afterHours, staff_unread: true })
      .eq('id', conversationId);
  }

  // ------------------------------------------------------------- staff/bandeja

  async inbox(includeClosed = false): Promise<ChatConversation[]> {
    let q = this.sb.client
      .from('chat_conversations')
      .select('*')
      .order('last_message_at', { ascending: false })
      .limit(200);
    if (!includeClosed) {
      q = q.neq('status', 'closed');
    }
    const { data, error } = await q;
    if (error) {
      throw error;
    }
    return (data ?? []) as ChatConversation[];
  }

  async markRead(conversationId: string, side: 'staff' | 'client'): Promise<void> {
    const patch =
      side === 'staff' ? { staff_unread: false } : { client_unread: false };
    await this.sb.client.from('chat_conversations').update(patch).eq('id', conversationId);
  }

  async setStatus(conversationId: string, status: ChatConversation['status']): Promise<void> {
    const patch: Record<string, any> = { status };
    if (status === 'closed') {
      patch['closed_at'] = new Date().toISOString();
    }
    const { error } = await this.sb.client
      .from('chat_conversations')
      .update(patch)
      .eq('id', conversationId);
    if (error) {
      throw error;
    }
  }

  /** Cuántas conversaciones esperan respuesta del despacho. */
  async pendingCount(): Promise<number> {
    const { count, error } = await this.sb.client
      .from('chat_conversations')
      .select('id', { count: 'exact', head: true })
      .eq('staff_unread', true)
      .neq('status', 'closed');
    if (error) {
      return 0;
    }
    return count ?? 0;
  }

  // ------------------------------------------------------------------ base KB

  async kbListAll(): Promise<ChatKbEntry[]> {
    const { data, error } = await this.sb.client
      .from('chat_kb')
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) {
      throw error;
    }
    return (data ?? []) as ChatKbEntry[];
  }

  async kbSave(entry: ChatKbEntry): Promise<ChatKbEntry> {
    const payload: Record<string, any> = {
      category: entry.category || 'general',
      question_es: entry.question_es.trim(),
      question_en: entry.question_en.trim(),
      answer_es: entry.answer_es.trim(),
      answer_en: entry.answer_en.trim(),
      keywords: entry.keywords.trim(),
      is_active: entry.is_active,
      sort_order: entry.sort_order
    };
    if (entry.id) {
      payload['id'] = entry.id;
    }
    const { data, error } = await this.sb.client
      .from('chat_kb')
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single();
    if (error) {
      throw error;
    }
    this.kbCache = null; // que el widget vuelva a cargarla
    return data as ChatKbEntry;
  }

  async kbRemove(id: string): Promise<void> {
    const { error } = await this.sb.client.from('chat_kb').delete().eq('id', id);
    if (error) {
      throw error;
    }
    this.kbCache = null;
  }
}
