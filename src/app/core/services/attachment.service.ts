import { Injectable } from '@angular/core';

import { SupabaseService } from './supabase.service';
import {
  ATTACHMENT_MAX_BYTES,
  AttachmentKind,
  AttachmentSubject,
  IntakeAttachment
} from '@core/models/intake-attachment.model';

/**
 * Fotos del intake (identificación, tarjeta de SSN, cheque anulado).
 *
 * Suben al bucket privado `intake-docs`, siempre bajo `<uid>/...` — es la ruta
 * que exige la política de Storage, así que un cliente no puede escribir ni
 * leer la carpeta de otro. Para mostrarlas se pide una URL firmada corta;
 * nunca se genera una URL pública.
 */
@Injectable({ providedIn: 'root' })
export class AttachmentService {
  private readonly bucket = 'intake-docs';
  private readonly table = 'intake_attachments';

  constructor(private readonly sb: SupabaseService) {}

  async listByUser(userId: string, taxYear?: number): Promise<IntakeAttachment[]> {
    let q = this.sb.client
      .from(this.table)
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: true });
    if (taxYear) {
      q = q.eq('tax_year', taxYear);
    }
    const { data, error } = await q;
    if (error) {
      throw error;
    }
    return (data ?? []) as IntakeAttachment[];
  }

  async upload(opts: {
    userId: string;
    file: File;
    subject: AttachmentSubject;
    kind: AttachmentKind;
    subjectIndex?: number | null;
    subjectName?: string | null;
    taxYear?: number | null;
    formId?: string | null;
    uploadedBy?: string | null;
  }): Promise<IntakeAttachment> {
    const { file, userId } = opts;
    if (file.size > ATTACHMENT_MAX_BYTES) {
      throw new Error('FILE_TOO_LARGE');
    }

    const safeName = file.name.replace(/[^\w.\-]+/g, '_');
    const year = opts.taxYear ?? new Date().getFullYear();
    const path = `${userId}/${year}/${opts.subject}${
      opts.subjectIndex != null ? '-' + opts.subjectIndex : ''
    }_${opts.kind}_${Date.now()}_${safeName}`;

    const { error: upErr } = await this.sb.client.storage
      .from(this.bucket)
      .upload(path, file, { upsert: false, contentType: file.type });
    if (upErr) {
      throw upErr;
    }

    const row: IntakeAttachment = {
      user_id: userId,
      form_id: opts.formId ?? null,
      tax_year: year,
      subject: opts.subject,
      subject_index: opts.subjectIndex ?? null,
      subject_name: opts.subjectName ?? null,
      kind: opts.kind,
      file_name: file.name,
      storage_path: path,
      mime_type: file.type || null,
      size_bytes: file.size,
      uploaded_by: opts.uploadedBy ?? userId
    };

    const { data, error } = await this.sb.client
      .from(this.table)
      .insert(row)
      .select('*')
      .single();
    if (error) {
      // No dejamos el archivo huérfano si falla el índice en la base.
      await this.sb.client.storage.from(this.bucket).remove([path]);
      throw error;
    }
    return data as IntakeAttachment;
  }

  /** URL temporal para ver el archivo (por defecto 10 minutos). */
  async signedUrl(storagePath: string, expiresInSec = 600): Promise<string> {
    const { data, error } = await this.sb.client.storage
      .from(this.bucket)
      .createSignedUrl(storagePath, expiresInSec);
    if (error) {
      throw error;
    }
    return data.signedUrl;
  }

  async remove(att: IntakeAttachment): Promise<void> {
    if (att.storage_path) {
      await this.sb.client.storage.from(this.bucket).remove([att.storage_path]);
    }
    if (att.id) {
      await this.sb.client.from(this.table).delete().eq('id', att.id);
    }
  }
}
