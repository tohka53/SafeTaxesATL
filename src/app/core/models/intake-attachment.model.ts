/**
 * Fotos que el cliente adjunta a su declaración: identificación, tarjeta de
 * Seguro Social, cheque anulado y documentos de los dependientes.
 *
 * Son datos MUY sensibles. Viven en el bucket privado `intake-docs`, cada
 * cliente dentro de su propia carpeta (<uid>/...), y sólo el dueño y el staff
 * pueden leerlos (ver supabase/migration-admin-modules.sql). Nunca se exponen
 * por URL pública: siempre se pide una URL firmada de corta duración.
 */
export type AttachmentSubject = 'taxpayer' | 'spouse' | 'dependent';

export type AttachmentKind =
  | 'id_photo'      // licencia / ID estatal / pasaporte
  | 'ssn_photo'     // tarjeta de Seguro Social o carta del ITIN
  | 'void_check'    // cheque anulado, para verificar la cuenta bancaria
  | 'proof_address'
  | 'other';

export interface IntakeAttachment {
  id?: string;
  user_id: string;
  form_id?: string | null;
  tax_year?: number | null;
  subject: AttachmentSubject;
  /** Posición del dependiente dentro del formulario (0-based). */
  subject_index?: number | null;
  subject_name?: string | null;
  kind: AttachmentKind;
  file_name: string;
  storage_path: string;
  mime_type?: string | null;
  size_bytes?: number | null;
  uploaded_by?: string | null;
  created_at?: string;
}

/** Clave estable para localizar un adjunto dentro del formulario. */
export function attachmentSlot(
  subject: AttachmentSubject,
  kind: AttachmentKind,
  index: number | null = null
): string {
  return index === null || index === undefined
    ? `${subject}:${kind}`
    : `${subject}:${index}:${kind}`;
}

/** Tipos aceptados y tamaño máximo por archivo. */
export const ATTACHMENT_ACCEPT = 'image/jpeg,image/png,image/webp,image/heic,application/pdf';
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024; // 10 MB
