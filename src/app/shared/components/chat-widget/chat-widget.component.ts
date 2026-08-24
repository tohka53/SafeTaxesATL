import { Component, ElementRef, OnDestroy, OnInit, ViewChild } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';

import { ChatService } from '@core/services/chat.service';
import { AuthService } from '@core/services/auth.service';
import { SettingsService } from '@core/services/settings.service';
import {
  ChatMessage,
  findKbMatch,
  kbAnswer,
  kbQuestion,
  ChatKbEntry
} from '@core/models/chat.model';

type Phase = 'chat' | 'contact';

/**
 * Burbuja de chat del sitio.
 *
 * Cómo se comporta:
 *  1. Responde con la base de conocimiento del despacho a cualquier hora —
 *     también de madrugada y en fin de semana. Nada de inventar: si no hay una
 *     entrada que encaje, lo dice.
 *  2. Invita a crear cuenta / iniciar sesión, porque con cuenta la conversación
 *     queda pegada a su expediente y el preparador ve el contexto.
 *  3. Cuando no sabe, busca una persona por su cuenta (esté abierto o no): la
 *     conversación entra en la bandeja del despacho. En horario la contestan en
 *     el momento; fuera de horario queda en cola para el siguiente día hábil.
 *  4. Pedir una persona NO calla al bot: sigue respondiendo lo que sepa hasta
 *     que alguien del despacho escriba de verdad en el hilo.
 *
 * Con sesión iniciada es el hilo permanente del cliente con el despacho.
 */
@Component({
  selector: 'app-chat-widget',
  templateUrl: './chat-widget.component.html'
})
export class ChatWidgetComponent implements OnInit, OnDestroy {
  open = false;
  phase: Phase = 'chat';
  ready = false;
  sending = false;
  draft = '';
  messages: ChatMessage[] = [];
  suggestions: ChatKbEntry[] = [];

  /** Datos que deja el visitante anónimo al pedir una persona. */
  contact = { name: '', email: '', phone: '' };
  contactError = '';

  /** El contenedor de mensajes, para dejarlo siempre en el último. */
  @ViewChild('thread') threadEl?: ElementRef<HTMLElement>;

  private conversationId: string | null = null;
  private poll?: ReturnType<typeof setInterval>;
  /**
   * Ya hay una persona en cola para este hilo. Ojo: esto NO calla al bot —
   * mientras nadie del despacho conteste, el asistente sigue resolviendo lo
   * que sepa. Sólo evita volver a pedir persona una y otra vez.
   */
  humanRequested = false;
  unread = 0;

  /**
   * Alguien del despacho ya escribió aquí. A partir de ese momento el bot se
   * calla: quien contesta es la persona, no el asistente.
   */
  get humanJoined(): boolean {
    return this.messages.some((m) => m.sender === 'staff');
  }

  constructor(
    private readonly chat: ChatService,
    private readonly auth: AuthService,
    private readonly settings: SettingsService,
    private readonly translate: TranslateService
  ) {}

  get enabled(): boolean {
    return this.chat.chatEnabled;
  }
  get isOpenNow(): boolean {
    return this.chat.isOpenNow;
  }
  get biz() {
    return this.settings.biz;
  }
  get signedIn(): boolean {
    return this.auth.isAuthenticated;
  }
  private get lang(): string {
    return this.translate.currentLang || 'es';
  }
  /** El idioma activo, para elegir la versión de cada pregunta sugerida. */
  get translateLang(): string {
    return this.lang;
  }

  ngOnInit(): void {
    // La burbuja no toca la red hasta que alguien la abre: no tiene sentido
    // crear conversaciones para todo el que entra a la landing.
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  async toggle(): Promise<void> {
    this.open = !this.open;
    if (!this.open) {
      this.stopPolling();
      return;
    }
    this.unread = 0;
    if (!this.conversationId) {
      await this.start();
    }
    this.startPolling();
  }

  private async start(): Promise<void> {
    this.ready = false;
    try {
      if (this.signedIn) {
        const conv = await this.chat.openClientConversation(this.lang);
        this.conversationId = conv.id;
        this.humanRequested = conv.status === 'waiting' || conv.status === 'human';
        this.messages = await this.chat.messages(conv.id);
        await this.chat.markRead(conv.id, 'client');
      } else {
        this.conversationId = await this.chat.openVisitorConversation(this.lang);
        this.messages = await this.chat.visitorThread(this.conversationId);
        // El visitante puede volver días después: si ya pidió persona, el hilo
        // trae mensajes del despacho o del sistema y no hay que pedirla otra vez.
        this.humanRequested = this.messages.some((m) => m.sender === 'staff');
      }

      const kb = await this.chat.knowledgeBase();
      this.suggestions = kb.slice(0, 4);

      if (!this.messages.length) {
        await this.say('system', this.t('chat.greeting'));
      }
    } catch (e) {
      console.warn('chat start', e);
      this.messages = [
        {
          id: 'local-error',
          sender: 'system',
          body: this.t('chat.unavailable'),
          created_at: new Date().toISOString()
        }
      ];
    } finally {
      this.ready = true;
      this.scrollToEnd();
    }
  }

  private t(key: string, params?: Record<string, unknown>): string {
    return this.translate.instant(key, params) as string;
  }

  /**
   * Baja el hilo al último mensaje. El setTimeout(0) espera a que Angular
   * pinte la burbuja nueva: sin él medimos la altura de antes y el mensaje
   * recién llegado se queda fuera de la vista.
   */
  private scrollToEnd(): void {
    setTimeout(() => {
      const el = this.threadEl?.nativeElement;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    });
  }

  // --------------------------------------------------------------- mensajes

  private async say(
    sender: 'bot' | 'system',
    body: string,
    kbId: string | null = null
  ): Promise<void> {
    if (!this.conversationId) {
      return;
    }
    // Se pinta de inmediato; si la escritura falla, el mensaje sigue en
    // pantalla pero no en la base — es sólo el saludo del bot.
    this.messages = [
      ...this.messages,
      {
        id: 'local-' + Date.now() + Math.random(),
        sender,
        body,
        created_at: new Date().toISOString()
      }
    ];
    this.scrollToEnd();
    try {
      if (this.signedIn) {
        await this.chat.post(this.conversationId, body, sender, kbId);
      } else {
        await this.chat.visitorPost(this.conversationId, body, sender, kbId);
      }
    } catch (e) {
      console.warn('chat say', e);
    }
  }

  async askSuggestion(entry: ChatKbEntry): Promise<void> {
    this.draft = kbQuestion(entry, this.lang);
    await this.send();
  }

  async send(): Promise<void> {
    const text = this.draft.trim();
    if (!text || this.sending || !this.conversationId) {
      return;
    }
    this.sending = true;
    this.draft = '';
    try {
      if (this.signedIn) {
        await this.chat.post(this.conversationId, text, 'client');
      } else {
        await this.chat.visitorPost(this.conversationId, text, 'visitor');
      }
      this.messages = [
        ...this.messages,
        {
          id: 'local-' + Date.now(),
          sender: this.signedIn ? 'client' : 'visitor',
          body: text,
          created_at: new Date().toISOString()
        }
      ];
      this.scrollToEnd();

      // Sólo cuando hay una persona escribiendo de verdad el bot se aparta.
      // Haber pedido persona no basta: mientras espera, el asistente sigue
      // contestando lo que sepa — también fuera del horario de oficina.
      if (this.humanJoined) {
        return;
      }

      const kb = await this.chat.knowledgeBase();
      const match = findKbMatch(text, kb);
      if (match) {
        await this.say('bot', kbAnswer(match.entry, this.lang), match.entry.id);
        void this.chat.registerHit(match.entry.id);
        if (!this.signedIn) {
          await this.say('system', this.t('chat.signInNudge'));
        }
      } else {
        await this.say('bot', this.t('chat.noAnswer'));
        await this.escalateNoAnswer();
      }
    } catch (e) {
      console.warn('chat send', e);
      await this.say('system', this.t('chat.sendError'));
    } finally {
      this.sending = false;
    }
  }

  // -------------------------------------------------------------- escalar

  /**
   * El bot se quedó sin respuesta: busca una persona él mismo, sea la hora que
   * sea. Dentro del horario la conversación entra a la bandeja y la contestan
   * en el momento; fuera de horario queda en la misma cola marcada como
   * `after_hours` y la ven al abrir.
   *
   * Si la escalada falla (red, RLS…) no dejamos al visitante sin salida: se
   * cae al mensaje de siempre, que le señala el botón manual y el teléfono.
   */
  private async escalateNoAnswer(): Promise<void> {
    if (!this.conversationId) {
      return;
    }
    if (this.humanRequested) {
      // Ya está en cola; repetir la escalada sólo ensucia la bandeja.
      await this.say('system', this.t('chat.waitingReply', { phone: this.biz.phone }));
      return;
    }
    try {
      if (this.signedIn) {
        await this.chat.requestHuman(this.conversationId, !this.isOpenNow);
      } else {
        // Se encola antes de pedirle los datos: si cierra la pestaña sin
        // rellenar el formulario, el despacho ve igualmente la pregunta.
        await this.chat.visitorRequestHuman(this.conversationId, !this.isOpenNow);
      }
      this.humanRequested = true;
      await this.say(
        'system',
        this.isOpenNow ? this.t('chat.handoffOpen') : this.t('chat.handoffClosed')
      );
      if (!this.signedIn) {
        this.phase = 'contact';
      }
    } catch (e) {
      console.warn('chat auto escalate', e);
      await this.offerHuman();
    }
  }

  /** Explica el siguiente paso según sea horario de oficina o no. */
  private async offerHuman(): Promise<void> {
    if (this.isOpenNow) {
      await this.say('system', this.t('chat.offerHumanOpen'));
    } else {
      await this.say(
        'system',
        this.t('chat.offerHumanClosed', { phone: this.biz.phone })
      );
    }
  }

  async requestHuman(): Promise<void> {
    if (!this.conversationId) {
      return;
    }
    if (this.signedIn) {
      // Ya sabemos quién es y cómo contactarle: no hace falta pedir datos.
      await this.chat.requestHuman(this.conversationId, !this.isOpenNow);
      this.humanRequested = true;
      await this.say(
        'system',
        this.isOpenNow ? this.t('chat.handoffOpen') : this.t('chat.handoffClosed')
      );
      return;
    }
    this.phase = 'contact';
  }

  async submitContact(): Promise<void> {
    const name = this.contact.name.trim();
    const email = this.contact.email.trim();
    const phone = this.contact.phone.trim();
    if (!name || (!email && !phone)) {
      this.contactError = this.t('chat.contactRequired');
      return;
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      this.contactError = this.t('val.email');
      return;
    }
    this.contactError = '';
    this.sending = true;
    try {
      await this.chat.visitorEscalate(
        this.conversationId!,
        { name, email, phone },
        !this.isOpenNow
      );
      const first = !this.humanRequested;
      this.humanRequested = true;
      this.phase = 'chat';
      // Si el bot ya avisó al escalar solo, no repetimos el mismo aviso;
      // basta confirmar que tenemos sus datos.
      await this.say(
        'system',
        first
          ? this.isOpenNow
            ? this.t('chat.handoffOpen')
            : this.t('chat.handoffClosed')
          : this.t('chat.contactSaved')
      );
    } catch (e) {
      console.warn('chat escalate', e);
      this.contactError = this.t('chat.sendError');
    } finally {
      this.sending = false;
    }
  }

  // -------------------------------------------------------------- refresco

  private startPolling(): void {
    this.stopPolling();
    // Cada 7 s mientras el panel esté abierto: suficiente para una conversación
    // y sin dejar una conexión viva cuando nadie está mirando.
    this.poll = setInterval(() => void this.refresh(), 7000);
  }

  private stopPolling(): void {
    if (this.poll) {
      clearInterval(this.poll);
      this.poll = undefined;
    }
  }

  private async refresh(): Promise<void> {
    if (!this.conversationId || this.sending) {
      return;
    }
    try {
      const fresh = this.signedIn
        ? await this.chat.messages(this.conversationId)
        : await this.chat.visitorThread(this.conversationId);
      // Sólo reemplazamos si el servidor tiene algo que no teníamos, para no
      // borrar los mensajes locales que aún no se guardaron.
      if (fresh.length >= this.messages.filter((m) => !m.id.startsWith('local-')).length) {
        const grew = fresh.length > this.messages.length;
        this.messages = fresh;
        if (grew) {
          this.scrollToEnd();
        }
      }
      if (this.signedIn) {
        await this.chat.markRead(this.conversationId, 'client');
      }
    } catch {
      /* un fallo de red puntual no debe romper el panel */
    }
  }

  trackMsg(_: number, m: ChatMessage): string {
    return m.id;
  }
}
