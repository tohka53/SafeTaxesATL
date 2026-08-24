import { Component, OnInit } from '@angular/core';

import { ReviewService } from '@core/services/review.service';
import { emptyReview, SiteReview } from '@core/models/site-review.model';

/**
 * Comentarios de la landing (admin). Se editan en línea: cada fila se
 * despliega, se guarda y vuelve a cerrarse. El orden se controla con las
 * flechas y se reescribe en bloque al soltar.
 */
@Component({
  selector: 'app-reviews',
  templateUrl: './reviews.component.html'
})
export class ReviewsComponent implements OnInit {
  reviews: SiteReview[] = [];
  loading = true;
  savingId: string | null = null;
  error: string | null = null;

  /** id de la fila abierta; 'new' mientras se crea una. */
  editingId: string | null = null;
  draft: SiteReview | null = null;

  constructor(private readonly svc: ReviewService) {}

  /** '★★★★★' para la calificación (el parser de plantillas no llama métodos
   *  sobre literales, así que se arma aquí). */
  stars(n: number): string {
    return '★'.repeat(Math.max(1, Math.min(5, n || 0)));
  }

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  private async reload(): Promise<void> {
    this.loading = true;
    try {
      this.reviews = await this.svc.listAll();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.loading = false;
    }
  }

  startNew(): void {
    const last = this.reviews[this.reviews.length - 1];
    this.draft = emptyReview((last?.sort_order ?? 0) + 10);
    this.editingId = 'new';
  }

  edit(r: SiteReview): void {
    this.draft = { ...r };
    this.editingId = r.id ?? null;
  }

  cancel(): void {
    this.draft = null;
    this.editingId = null;
  }

  get canSave(): boolean {
    return !!this.draft?.author.trim() && !!(this.draft.text_es.trim() || this.draft.text_en.trim());
  }

  async save(): Promise<void> {
    if (!this.draft || !this.canSave) {
      return;
    }
    this.savingId = this.editingId;
    this.error = null;
    try {
      await this.svc.save(this.draft);
      this.cancel();
      await this.reload();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    } finally {
      this.savingId = null;
    }
  }

  async togglePublished(r: SiteReview): Promise<void> {
    try {
      await this.svc.save({ ...r, is_published: !r.is_published });
      await this.reload();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    }
  }

  async remove(r: SiteReview): Promise<void> {
    if (!r.id) {
      return;
    }
    // Sin confirm() del navegador: se despublica primero y se borra desde el
    // detalle, para no perder un comentario por un clic accidental.
    try {
      await this.svc.remove(r.id);
      await this.reload();
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    }
  }

  async move(index: number, delta: number): Promise<void> {
    const target = index + delta;
    if (target < 0 || target >= this.reviews.length) {
      return;
    }
    const next = [...this.reviews];
    [next[index], next[target]] = [next[target], next[index]];
    this.reviews = next;
    try {
      await this.svc.reorder(next);
    } catch (e: any) {
      this.error = String(e?.message ?? e);
    }
  }
}
