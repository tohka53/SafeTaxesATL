import { Component, OnInit } from '@angular/core';

import { ChatService } from '@core/services/chat.service';
import { ChatKbEntry } from '@core/models/chat.model';

function emptyEntry(sortOrder: number): ChatKbEntry {
  return {
    id: '',
    category: 'general',
    question_es: '',
    question_en: '',
    answer_es: '',
    answer_en: '',
    keywords: '',
    is_active: true,
    sort_order: sortOrder
  };
}

/**
 * Base de conocimiento del asistente (admin).
 *
 * Esto es todo lo que el bot sabe decir: no hay ninguna IA detrás, así que
 * nada sale de aquí sin que alguien del despacho lo haya escrito. Lo que no
 * esté en esta lista, el bot lo pasa a una persona.
 *
 * `hit_count` muestra qué se pregunta de verdad — útil para decidir qué
 * entrada falta escribir.
 */
@Component({
  selector: 'app-chat-kb',
  templateUrl: './chat-kb.component.html'
})
export class ChatKbComponent implements OnInit {
  readonly categories = ['general', 'forms', 'documents', 'process', 'office'];

  entries: ChatKbEntry[] = [];
  loading = true;
  saving = false;
  error = '';

  draft: ChatKbEntry | null = null;
  editingId: string | null = null;

  constructor(private readonly chat: ChatService) {}

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  private async reload(): Promise<void> {
    this.loading = true;
    try {
      this.entries = await this.chat.kbListAll();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.loading = false;
    }
  }

  get totalHits(): number {
    return this.entries.reduce((a, e) => a + (e.hit_count ?? 0), 0);
  }

  startNew(): void {
    const last = this.entries[this.entries.length - 1];
    this.draft = emptyEntry((last?.sort_order ?? 0) + 10);
    this.editingId = 'new';
  }

  edit(e: ChatKbEntry): void {
    this.draft = { ...e };
    this.editingId = e.id;
  }

  cancel(): void {
    this.draft = null;
    this.editingId = null;
  }

  get canSave(): boolean {
    if (!this.draft) {
      return false;
    }
    const hasQuestion = !!(this.draft.question_es.trim() || this.draft.question_en.trim());
    const hasAnswer = !!(this.draft.answer_es.trim() || this.draft.answer_en.trim());
    return hasQuestion && hasAnswer;
  }

  async save(): Promise<void> {
    if (!this.draft || !this.canSave) {
      return;
    }
    // Si sólo se llenó un idioma, se copia al otro: mejor responder en el
    // idioma equivocado que dejar la respuesta vacía.
    const d = { ...this.draft };
    d.question_es = d.question_es.trim() || d.question_en.trim();
    d.question_en = d.question_en.trim() || d.question_es;
    d.answer_es = d.answer_es.trim() || d.answer_en.trim();
    d.answer_en = d.answer_en.trim() || d.answer_es;

    this.saving = true;
    this.error = '';
    try {
      await this.chat.kbSave(d);
      this.cancel();
      await this.reload();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.saving = false;
    }
  }

  async toggleActive(e: ChatKbEntry): Promise<void> {
    try {
      await this.chat.kbSave({ ...e, is_active: !e.is_active });
      await this.reload();
    } catch (err: any) {
      this.error = String(err?.message ?? err);
    }
  }

  async remove(e: ChatKbEntry): Promise<void> {
    if (!e.id) {
      return;
    }
    try {
      await this.chat.kbRemove(e.id);
      await this.reload();
    } catch (err: any) {
      this.error = String(err?.message ?? err);
    }
  }

  trackEntry(_: number, e: ChatKbEntry): string {
    return e.id;
  }
}
