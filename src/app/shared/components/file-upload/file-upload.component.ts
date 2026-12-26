import {
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges
} from '@angular/core';

import { AttachmentService } from '@core/services/attachment.service';
import { AuthService } from '@core/services/auth.service';
import {
  ATTACHMENT_ACCEPT,
  ATTACHMENT_MAX_BYTES,
  AttachmentKind,
  AttachmentSubject,
  IntakeAttachment
} from '@core/models/intake-attachment.model';

/**
 * Subida de una foto obligatoria/opcional del intake (ID, tarjeta de SSN,
 * cheque anulado). Sube directo al bucket privado y avisa al formulario
 * padre para que la validación "es obligatorio adjuntar" pueda pasar.
 *
 * Si el visitante no ha iniciado sesión no hay dónde guardar el archivo de
 * forma segura, así que el componente lo dice en vez de fingir que subió.
 */
@Component({
  selector: 'app-file-upload',
  templateUrl: './file-upload.component.html'
})
export class FileUploadComponent implements OnInit, OnChanges {
  /** Etiqueta visible; se traduce en el padre. */
  @Input() label = '';
  @Input() hint = '';
  @Input() required = false;
  @Input() subject: AttachmentSubject = 'taxpayer';
  @Input() kind: AttachmentKind = 'id_photo';
  @Input() subjectIndex: number | null = null;
  @Input() subjectName: string | null = null;
  @Input() taxYear: number | null = null;
  @Input() disabled = false;
  /** Adjunto ya existente (al reabrir un borrador). */
  @Input() existing: IntakeAttachment | null = null;

  @Output() uploaded = new EventEmitter<IntakeAttachment>();
  @Output() removed = new EventEmitter<IntakeAttachment>();

  readonly accept = ATTACHMENT_ACCEPT;
  readonly maxMb = Math.round(ATTACHMENT_MAX_BYTES / (1024 * 1024));

  attachment: IntakeAttachment | null = null;
  busy = false;
  error: string | null = null;
  previewUrl: string | null = null;

  constructor(
    private readonly attachments: AttachmentService,
    private readonly auth: AuthService
  ) {}

  ngOnInit(): void {
    this.attachment = this.existing;
  }

  /**
   * Los adjuntos guardados llegan después de pintar el formulario; sin esto,
   * al reabrir un borrador las fotos ya subidas no se veían.
   */
  ngOnChanges(changes: SimpleChanges): void {
    if (changes['existing'] && !changes['existing'].firstChange && !this.busy) {
      this.attachment = this.existing;
    }
  }

  get satisfied(): boolean {
    return !this.required || !!this.attachment;
  }

  async onFile(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }
    this.error = null;

    const userId = this.auth.userId;
    if (!userId) {
      this.error = 'auth';
      input.value = '';
      return;
    }
    if (file.size > ATTACHMENT_MAX_BYTES) {
      this.error = 'size';
      input.value = '';
      return;
    }

    this.busy = true;
    try {
      const att = await this.attachments.upload({
        userId,
        file,
        subject: this.subject,
        kind: this.kind,
        subjectIndex: this.subjectIndex,
        subjectName: this.subjectName,
        taxYear: this.taxYear
      });
      this.attachment = att;
      this.uploaded.emit(att);
    } catch (e: any) {
      console.warn('upload', e);
      this.error = e?.message === 'FILE_TOO_LARGE' ? 'size' : 'upload';
    } finally {
      this.busy = false;
      input.value = '';
    }
  }

  async view(): Promise<void> {
    if (!this.attachment) {
      return;
    }
    try {
      this.previewUrl = await this.attachments.signedUrl(this.attachment.storage_path);
      window.open(this.previewUrl, '_blank', 'noopener');
    } catch (e) {
      console.warn('signedUrl', e);
      this.error = 'preview';
    }
  }

  async remove(): Promise<void> {
    if (!this.attachment || this.disabled) {
      return;
    }
    const att = this.attachment;
    this.busy = true;
    try {
      await this.attachments.remove(att);
      this.attachment = null;
      this.removed.emit(att);
    } catch (e) {
      console.warn('remove attachment', e);
      this.error = 'remove';
    } finally {
      this.busy = false;
    }
  }
}
