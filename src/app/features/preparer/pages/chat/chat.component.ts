import { Component, OnDestroy, OnInit } from '@angular/core';

import { ChatService } from '@core/services/chat.service';
import { ProfileService } from '@core/services/profile.service';
import { ChatConversation, ChatMessage } from '@core/models/chat.model';

/**
 * Bandeja de conversaciones (staff).
 *
 * Junta los dos orígenes en una sola lista: lo que llega del widget del sitio
 * (visitantes sin cuenta) y los hilos internos de los clientes. Lo que espera
 * respuesta va primero, porque es lo único que de verdad urge.
 */
@Component({
  selector: 'app-preparer-chat',
  templateUrl: './chat.component.html'
})
export class ChatComponent implements OnInit, OnDestroy {
  conversations: ChatConversation[] = [];
  selected: ChatConversation | null = null;
  messages: ChatMessage[] = [];

  loading = true;
  loadingThread = false;
  sending = false;
  error = '';
  reply = '';
  includeClosed = false;
  filter: 'all' | 'waiting' | 'public' | 'client' = 'all';

  /** Nombre del cliente por id, para no mostrar UUIDs en la lista. */
  private names: Record<string, string> = {};

  private poll?: ReturnType<typeof setInterval>;

  constructor(
    private readonly chat: ChatService,
    private readonly profiles: ProfileService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.reload();
    // La bandeja se refresca sola: quien la deja abierta ve entrar lo nuevo.
    this.poll = setInterval(() => void this.reload(true), 15000);
  }

  ngOnDestroy(): void {
    if (this.poll) {
      clearInterval(this.poll);
    }
  }

  get visible(): ChatConversation[] {
    const list = this.conversations.filter((c) => {
      if (this.filter === 'waiting') {
        return c.staff_unread || c.status === 'waiting';
      }
      if (this.filter === 'public' || this.filter === 'client') {
        return c.kind === this.filter;
      }
      return true;
    });
    // Lo pendiente arriba; dentro de cada grupo, lo más reciente primero.
    return [...list].sort((a, b) => {
      const pa = a.staff_unread || a.status === 'waiting' ? 0 : 1;
      const pb = b.staff_unread || b.status === 'waiting' ? 0 : 1;
      return pa !== pb ? pa - pb : b.last_message_at.localeCompare(a.last_message_at);
    });
  }

  get pending(): number {
    return this.conversations.filter((c) => c.staff_unread || c.status === 'waiting').length;
  }

  async reload(silent = false): Promise<void> {
    if (!silent) {
      this.loading = true;
    }
    try {
      this.conversations = await this.chat.inbox(this.includeClosed);
      await this.loadNames();
      if (this.selected) {
        const still = this.conversations.find((c) => c.id === this.selected!.id);
        if (still) {
          this.selected = still;
          await this.loadThread(still, true);
        }
      }
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.loading = false;
    }
  }

  /** Resuelve los nombres de los clientes con cuenta, una sola vez cada uno. */
  private async loadNames(): Promise<void> {
    const missing = this.conversations
      .map((c) => c.user_id)
      .filter((id): id is string => !!id && !this.names[id]);
    await Promise.all(
      [...new Set(missing)].map(async (id) => {
        try {
          const p = await this.profiles.get(id);
          this.names[id] = p?.full_name || p?.email || id.slice(0, 8);
        } catch {
          this.names[id] = id.slice(0, 8);
        }
      })
    );
  }

  who(c: ChatConversation): string {
    if (c.user_id) {
      return this.names[c.user_id] ?? '…';
    }
    return c.visitor_name || c.visitor_email || c.visitor_phone || '—';
  }

  async select(c: ChatConversation): Promise<void> {
    this.selected = c;
    await this.loadThread(c);
    if (c.staff_unread) {
      await this.chat.markRead(c.id, 'staff');
      c.staff_unread = false;
    }
  }

  private async loadThread(c: ChatConversation, silent = false): Promise<void> {
    if (!silent) {
      this.loadingThread = true;
      this.messages = [];
    }
    try {
      this.messages = await this.chat.messages(c.id);
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.loadingThread = false;
    }
  }

  async send(): Promise<void> {
    const body = this.reply.trim();
    if (!body || !this.selected || this.sending) {
      return;
    }
    this.sending = true;
    try {
      await this.chat.post(this.selected.id, body, 'staff');
      this.reply = '';
      this.selected.status = 'human';
      await this.loadThread(this.selected, true);
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.sending = false;
    }
  }

  async close(): Promise<void> {
    if (!this.selected) {
      return;
    }
    await this.chat.setStatus(this.selected.id, 'closed');
    this.selected.status = 'closed';
    await this.reload(true);
  }

  async reopen(): Promise<void> {
    if (!this.selected) {
      return;
    }
    await this.chat.setStatus(this.selected.id, 'human');
    this.selected.status = 'human';
    await this.reload(true);
  }

  trackConv(_: number, c: ChatConversation): string {
    return c.id;
  }
  trackMsg(_: number, m: ChatMessage): string {
    return m.id;
  }
}
