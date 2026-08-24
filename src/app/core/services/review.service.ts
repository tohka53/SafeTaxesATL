import { Injectable } from '@angular/core';

import { SupabaseService } from './supabase.service';
import { SiteReview } from '@core/models/site-review.model';

/**
 * Comentarios de la landing. La lectura pública está limitada por RLS a las
 * publicadas; el staff ve también las ocultas.
 */
@Injectable({ providedIn: 'root' })
export class ReviewService {
  private readonly table = 'site_reviews';

  constructor(private readonly sb: SupabaseService) {}

  /** Para la landing: sólo publicadas, en orden. Nunca lanza. */
  async listPublished(): Promise<SiteReview[]> {
    try {
      const { data, error } = await this.sb.client
        .from(this.table)
        .select('*')
        .eq('is_published', true)
        .order('sort_order', { ascending: true });
      if (error) {
        throw error;
      }
      return (data ?? []) as SiteReview[];
    } catch (e) {
      console.warn('site_reviews: no se pudieron cargar', e);
      return [];
    }
  }

  /** Para el panel: todas, publicadas y ocultas. */
  async listAll(): Promise<SiteReview[]> {
    const { data, error } = await this.sb.client
      .from(this.table)
      .select('*')
      .order('sort_order', { ascending: true });
    if (error) {
      throw error;
    }
    return (data ?? []) as SiteReview[];
  }

  async save(review: SiteReview): Promise<SiteReview> {
    const payload: Record<string, any> = {
      author: review.author.trim(),
      role_label: (review.role_label || '').trim() || null,
      rating: review.rating,
      text_en: review.text_en.trim(),
      text_es: review.text_es.trim(),
      is_published: review.is_published,
      sort_order: review.sort_order
    };
    if (review.id) {
      payload['id'] = review.id;
    }
    const { data, error } = await this.sb.client
      .from(this.table)
      .upsert(payload, { onConflict: 'id' })
      .select('*')
      .single();
    if (error) {
      throw error;
    }
    return data as SiteReview;
  }

  async remove(id: string): Promise<void> {
    const { error } = await this.sb.client.from(this.table).delete().eq('id', id);
    if (error) {
      throw error;
    }
  }

  /** Reescribe el orden de toda la lista tras mover una fila. */
  async reorder(reviews: SiteReview[]): Promise<void> {
    await Promise.all(
      reviews.map((r, i) =>
        this.sb.client
          .from(this.table)
          .update({ sort_order: (i + 1) * 10 })
          .eq('id', r.id!)
      )
    );
  }
}
