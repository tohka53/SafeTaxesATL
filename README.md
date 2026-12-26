# Tax CRM — Qualitech Professional Services

CRM y portal de clientes para preparación de impuestos (USA). Landing pública
bilingüe (ES/EN), formularios de intake con descarga de PDF + envío por correo +
registro en base de datos, autenticación por roles, y un área interna donde el
preparador gestiona clientes, formularios por año (carpetas) y documentos.

**Esta instancia está configurada para
[Qualitech Professional Services](https://www.qualitechboston.com/)**
(671 Adams St, Suite #1, Boston, MA 02122): la landing, la página de servicios,
"Nosotros", los protocolos de entrega de documentos y los formularios
dinámicos reproducen lo que el despacho publica en su sitio y en
`formsqualitechboston.vercel.app`, pero ahora **dentro del sistema**, de modo
que lo que el cliente llena queda guardado y el preparador lo ve en el CRM.

El proyecto sigue siendo *white-label*: la marca y todos los datos del negocio
(nombre, iniciales, dirección, teléfono, fax, correo, horarios, cifras) viven
en un solo bloque de configuración — ver
[§3.1 Marca / multi-sede](#31-marca--despliegue-para-otra-sede) — y los
formularios dinámicos se editan desde la app (preparador/admin → *Form
Builder*), sin tocar código.

**Stack:** Angular 18 (NgModules) · Tailwind CSS 3 + Flowbite · Supabase
(Auth + Postgres + Storage) · ngx-translate · jsPDF.

---

## 1. Requisitos

- Node.js 18+ (probado con Node 22)
- npm 9+

## 2. Instalación

```bash
npm install
```

## 3. Configurar Supabase

1. **Pon las llaves del proyecto de Qualitech** en
   `src/environments/environment.ts` y `environment.development.ts`
   (`supabaseUrl` y `supabaseAnonKey` están como `TODO-...`). La
   `sb_secret_...` **nunca** va en el frontend.
2. Ejecuta el esquema: copia [`supabase/schema.sql`](./supabase/schema.sql) en
   el **SQL Editor** de Supabase y córrelo (crea tablas, RLS, bucket y triggers).
3. Corre las migraciones de [`supabase/`](./supabase) (`migration-contacts.sql`,
   `migration-extra.sql`, `migration-message-log.sql`, `migration-tax-cases.sql`,
   `migration-templates.sql` y `migration-form-definitions.sql`, que crea la
   tabla `form_definitions`).
4. Corre
   [`supabase/migration-admin-modules.sql`](./supabase/migration-admin-modules.sql):
   añade el rol `super_admin`, la tabla `site_settings` (datos del despacho),
   `site_reviews` (comentarios de la landing, con las reseñas actuales ya
   sembradas), `intake_attachments` y el bucket privado `intake-docs`. Al final
   del archivo está la línea para nombrarte super admin:
   `update public.profiles set role = 'super_admin' where email = 'tu@correo.com';`
5. Corre [`supabase/migration-chat.sql`](./supabase/migration-chat.sql): crea el
   asistente (`chat_kb`, con un set inicial de respuestas), las conversaciones
   (`chat_conversations`, `chat_messages`), las funciones que atienden al
   visitante anónimo y el horario de atención del chat.
6. **Carga los formularios de Qualitech**: copia
   [`supabase/migration-qualitech-forms.sql`](./supabase/migration-qualitech-forms.sql)
   en el SQL Editor y córrelo. Hace *upsert* de los 6 formularios dinámicos, así
   que **no lo vuelvas a correr** si el despacho ya editó algo desde el Form
   Builder (revertiría esos cambios).
7. Corre
   [`supabase/migration-form-submissions.sql`](./supabase/migration-form-submissions.sql):
   añade a `leads` las columnas de **quién envió** cada formulario (`user_id`,
   `submitted_name`, `submitted_email`, `form_slug`), endurece la política de
   insert para que nadie pueda firmar un envío con la cuenta de otro y deja que
   el cliente lea sus propios envíos desde el portal.
8. Corre
   [`supabase/migration-billing.sql`](./supabase/migration-billing.sql): crea los
   cobros (`billing_charges`) y la bitácora de avisos (`billing_notices`).
9. En **Authentication → URL Configuration**:

   | Campo | Valor |
   |---|---|
   | Site URL | `https://safetaxesatl.vercel.app` |
   | Redirect URLs | `https://safetaxesatl.vercel.app/**`, `http://localhost:4200/**` y, si usas previews, `https://*.vercel.app/**` |

   Los correos de confirmación y de recuperación vuelven al **origen real del
   navegador** (`redirectBase()` en `core/services/auth.service.ts`), no a un
   valor fijo: así el enlace funciona igual pedido desde producción, desde una
   preview o en local. Si un origen no está en esa lista, Supabase lo ignora y
   manda al *Site URL*, y el usuario aterriza donde no toca.
10. (Opcional) Despliega las funciones de correo: la de formularios y
   `send-billing-notice`, la de avisos de cobro — ver
   [`supabase/README.md`](./supabase/README.md).
11. Regístrate en la app y nómbrate super admin (línea al final de `migration-admin-modules.sql`):
   ```sql
   update public.profiles set role = 'super_admin' where email = 'tu@correo.com';
   ```

### 3.1 Marca / despliegue para otra sede

Desde la app: **Administración → Datos de la empresa** (`/preparer/settings`)
edita dirección, teléfono, fax, correo, horario, WhatsApp, cifras de la landing
y **el año fiscal que se está declarando**. Eso vive en `site_settings` y es lo
que manda en producción.

`environment.ts` sigue siendo el respaldo: si la base no responde o la fila no
existe, la página usa esos valores en vez de quedarse en blanco (la carga tiene
un límite de ~1,2 s para no retrasar el primer pintado). También hay valores que
sólo viven en el código:

- `src/environments/environment.ts` y `environment.development.ts`:
  - `brandName` (nombre completo: PDFs, correos, pie de página),
    `brandShortName` (navbar y sidebar), `brandInitials` (badge del logo),
    `brandSlug` (prefijo de los archivos descargados).
  - `business`: dirección, `mapQuery` (mapa de contacto), teléfono, fax,
    correo, WhatsApp, Messenger, horarios, años de experiencia, clientes
    atendidos, aviso de temporada y `documentsLeadWeeks` (el protocolo de
    "documentos N semanas antes de la cita" que aparece en la landing, en
    servicios, en contacto y en el catálogo de formularios).
- `tailwind.config.js`: escalas `brand` y `accent`. Las actuales salen del
  sitio del cliente — azul `#2EA3F2` y verde `#27CB8B`.
- Edge Function `send-tax-email`: secret `BRAND_NAME` (correo enviado al
  cliente/preparador). Ver [`supabase/README.md`](./supabase/README.md).
- Textos: `src/assets/i18n/en.json` y `es.json` (todo el contenido público
  está ahí; ninguna plantilla lleva copy fijo).

Para desplegar una versión con otra marca para otra sede: cambia esos valores
y despliega con tu propio proyecto de Supabase y Vercel.

### 3.2 Roles

| Rol | Puede |
|---|---|
| `client` | su propio expediente |
| `preparer` | expedientes de clientes, formularios, contactos, cobros, plantillas |
| `admin` | además: datos de la empresa, comentarios, formularios externos |
| `super_admin` | además: gestionar usuarios y asignar roles |

El cambio de rol lo protege un **trigger en la base** (`guard_role_change`), no
sólo la interfaz: si quien lo intenta no es `super_admin`, Postgres lo rechaza.
Mientras no exista ningún super admin, el trigger deja pasar los cambios para
poder arrancar.

Invitar usuarios nuevos desde la app necesita la Edge Function
[`supabase/functions/admin-users`](./supabase/functions/admin-users) (usa la
service_role key, que nunca puede ir en el front):

```bash
supabase functions deploy admin-users --project-ref <REF>
supabase secrets set SITE_URL=https://tu-dominio
```

Sin desplegarla todo lo demás funciona: la persona se registra normalmente y
el super admin le asigna el rol desde `/preparer/users`.

### 3.3 Atajo: todo de una vez

Si arrancas de cero (o reutilizas el proyecto Supabase de SafeTaxes), pega
[`supabase/setup-qualitech-en-safetaxes.sql`](./supabase/setup-qualitech-en-safetaxes.sql)
entero en el SQL Editor: lleva las migraciones de admin, chat y formularios en
orden, más la promoción a `super_admin`. Es idempotente. Después corre aparte
`migration-form-submissions.sql` y `migration-billing.sql`.

## 4. Ejecutar

```bash
npm start          # ng serve  → http://localhost:4200
npm run build      # build de producción → dist/
```

---

## 5. Estructura

```
src/app/
├─ core/                # modelos, servicios (Supabase, auth, forms, form-def, docs, pdf, email), guards
├─ shared/              # SharedModule: navbar, footer, language-switcher,
│                       #   dynamic-form / client-profile-form (reutilizables) y process-stepper
└─ features/
   ├─ landing/          # home, about, services, privacy, contact,
   │                    #   catálogo de formularios (/formulario) y formulario público (/formulario/:type)
   ├─ auth/             # login y registro
   ├─ client/           # dashboard, perfil, mis formularios, editor, estado
   └─ preparer/         # clientes, detalle (carpetas por año + carga), leads,
                        #   billing (cobros y avisos), templates,
                        #   form-builder, settings (datos de la
                        #   empresa), reviews (comentarios), users (roles),
                        #   chat (bandeja) y chat-kb (asistente)
supabase/
├─ schema.sql                        # tablas + RLS + storage (incl. form_definitions)
├─ migration-form-definitions.sql    # crea form_definitions + seed genérico
├─ migration-qualitech-forms.sql     # seed de los 6 formularios de Qualitech
├─ migration-admin-modules.sql       # super_admin, site_settings, site_reviews,
│                                    #   intake_attachments + bucket intake-docs
├─ migration-chat.sql                # asistente, conversaciones y horario del chat
├─ migration-form-submissions.sql    # quién envió cada formulario (user_id, nombre,
│                                    #   correo, enlace usado) + RLS del registro
├─ migration-billing.sql             # cobros y bitácora de avisos
├─ setup-qualitech-en-safetaxes.sql  # las migraciones anteriores concatenadas, para
│                                    #   pegar de una vez en el SQL Editor
├─ functions/send-tax-email/         # Edge Function de correo (Resend)
├─ functions/send-billing-notice/    # Edge Function de avisos de cobro (Resend; SMS apagado)
├─ functions/admin-users/            # Edge Function de alta de usuarios (service_role)
└─ README.md
src/assets/i18n/        # es.json / en.json
```

## 6. Funcionalidades implementadas

- **Sitio público bilingüe**: inicio (servicios, por qué elegirnos, protocolo
  de atención, enlaces del IRS, reseñas), Nosotros (historia y equipo),
  Servicios (detalle de impuestos, contabilidad, nómina y notaría con enlace
  directo al formulario de cada uno), Privacidad y Términos, y Contacto con
  mapa, horarios, WhatsApp y Messenger.
- **Formularios de Qualitech dentro del sistema.** Los mismos del sitio de
  formularios, disponibles tanto en el portal del cliente (internos) como en
  enlaces públicos (externos), y **todo lo enviado se guarda**:

  | Formulario | Ruta original | En el sistema |
  |---|---|---|
  | New Customer Form (EN/ES) | `/formen`, `/formispa` | `client_profile` (componente propio, bilingüe) |
  | Self Employed Clients | `/formsc` | `schedule_c` |
  | Multifamily Property Owners | `/formprode` | `real_estate` |
  | New Business Customer | `/formbink` | `business_intake` |
  | Daycare Deductions | `/formcare` | `daycare` |
  | Employee Setup Sheet | `/formemp` | `employee` |
  | Company Payroll Setup | `/formcpay` | `payroll` |

  **Esas rutas originales funcionan tal cual dentro de la app** — están
  impresas, en códigos QR y en chats que ya no se pueden corregir. Las declara
  [`src/app/features/landing/legacy-form-routes.ts`](./src/app/features/landing/legacy-form-routes.ts),
  que es la única fuente de verdad: el routing de la landing genera las rutas a
  partir de esa lista. `/formen` y `/formispa` además fijan el idioma, y `/home`
  redirige al inicio. Conviven con `/formulario` (catálogo) y `/formulario/:type`.

  Antes de enviar, cualquier formulario público pide **nombre y correo de quien
  lo envía** — no bastan los campos del propio formulario, que a menudo son de
  otra persona (en el alta de un empleado son del empleado, no del contable que
  la manda). Si hay sesión iniciada, el envío se firma con `user_id` y el
  cliente lo ve en *Mis formularios*; si no, queda como envío sin cuenta. El
  despacho lo ve todo en **Formularios externos**, con quién lo mandó y por qué
  enlace entró.

  Los grupos de casillas del original (tipo de pago, estado civil, tipo de
  entidad…) se modelan como `select`, porque eran excluyentes. La foto/ID del
  Employee Setup Sheet no es un campo del formulario: el cliente la adjunta
  desde los documentos de su cuenta. La cuadrícula de niños del formulario de
  guardería se modela como 10 filas (nombre, fecha de nacimiento, monto);
  se pueden agregar o quitar desde el Form Builder.
- **Intake público** → descarga PDF + **guarda el prospecto en `leads`** +
  correo (cuando la Edge Function está desplegada).
- **Auth + roles** (cliente / preparador / admin) con guards de ruta. Con la
  sesión iniciada el sitio público no se muestra: inicio, nosotros, servicios,
  contacto y el catálogo de formularios llevan directo al CRM. Los enlaces a un
  formulario concreto (`/formulario/:type`, `/formsc`…) y la página de privacidad
  sí abren, pero sin el menú público. Para revisar el sitio sin cerrar sesión,
  una ventana de incógnito. Cerrar sesión la borra del navegador aunque no haya
  red: el aviso al servidor va después y no se espera.
- **Cliente:** perfil editable (incl. SSN/banco), formularios por año, editor
  (auto-rellena desde el perfil; editable hasta enviar), estado del proceso.
- **Preparador:** lista de clientes con búsqueda, detalle con **datos
  personales**, **formularios por año en carpetas (clic para abrir)**,
  **carga de documentos finales** a Storage, control del paso del proceso, y
  bandeja de **leads** del landing.
- **Form Builder (preparador/admin):** los 6 formularios dinámicos se guardan
  en la tabla `form_definitions` y se editan desde la app — agregar/quitar
  secciones y campos, cambiar tipo de campo, activar/desactivar un
  formulario — sin desplegar código nuevo.
- **Cobros (`/preparer/billing`):** el personal registra lo que debe cada
  cliente (concepto, monto, fecha límite) y le manda el aviso por correo en
  español o en inglés. El texto cambia solo según el cobro esté por vencer,
  venza hoy o esté vencido, y antes de enviar se ve el correo tal como le llega
  al cliente. Se puede crear el mismo cobro para varios clientes y enviar el
  aviso a todos los seleccionados: salen uno por uno, con opción de detener y de
  reintentar sólo los que fallaron. Cada intento queda en la bitácora, también
  los que fallan. Los avisos no salen solos: siempre los manda una persona.
  Los cobros de un cliente con cuenta también se ven y se crean en su expediente
  (`/preparer/clients/:id`), y uno que ya se cobró se puede registrar
  directamente como pagado. Mientras no haya llave de Resend funciona en modo de
  prueba: el aviso le llega a quien lo envía, no al cliente. El mensaje de texto
  está construido pero apagado — ver [`supabase/README.md`](./supabase/README.md).
- **Datos de la empresa (admin):** dirección, teléfono, horario, año fiscal y
  cifras de la landing, editables sin tocar código (`site_settings`).
- **Comentarios (admin):** las reseñas de la página de inicio se crean, ordenan,
  publican y ocultan desde el panel (`site_reviews`). Sólo las administra la
  oficina; no hay envío público, así que no hay spam que moderar.
- **Usuarios (super admin):** lista de cuentas, cambio de rol, activar/desactivar
  e invitación por correo.
- **Validaciones y documentos del intake:** SSN/ITIN validado contra los rangos
  que el IRS realmente emite; routing number con dígito verificador ABA y número
  de cuenta de 4–17 dígitos; cada dependiente declarado exige nombre, SSN y foto
  de su identificación y su tarjeta de SSN; si se piden datos bancarios se pide
  también el cheque anulado. Los archivos van al bucket privado `intake-docs`,
  cada cliente en su propia carpeta.
- **PDF** estilo escritorio (jsPDF) con el membrete del despacho (dirección,
  teléfono, fax, correo), reutilizado para descarga y adjunto de correo.
- **Restablecimiento de contraseña:** `/auth/forgot` manda el enlace y
  `/auth/reset` pone la nueva. Desde dentro se cambia en `/auth/password`: la
  misma pantalla, con el menú del CRM. Mínimo 8 caracteres, aquí y en el
  registro.
- **Chat.** Una burbuja en todo el sitio:
  - Responde con la base del asistente (`chat_kb`) — **sin IA**: repite sólo lo
    que el despacho escribió en Administración → Asistente. Lo que no está,
    no se contesta, se escala. Es la postura prudente: un bot que improvisa
    sobre impuestos es un riesgo para el despacho, no una comodidad.
  - **Contesta a cualquier hora**, también de madrugada y en fin de semana. El
    horario de oficina decide *cuándo responde una persona*, no cuándo responde
    el asistente.
  - Invita a iniciar sesión, porque con cuenta la conversación queda pegada al
    expediente y el preparador ve el contexto.
  - Cuando no sabe, **busca una persona él solo**, esté abierto o cerrado: la
    conversación entra en la bandeja (`/preparer/chat`) en ese momento. En
    horario la atienden en vivo; fuera de horario queda marcada `after_hours`
    para el siguiente día hábil. Al visitante anónimo se le piden sus datos de
    contacto, pero la pregunta ya está en la bandeja aunque cierre la pestaña
    sin rellenarlos. El horario se configura día por día, con zona horaria, en
    Datos de la empresa.
  - Pedir una persona **no calla al bot**: sigue resolviendo lo que sepa
    mientras espera. Sólo se aparta cuando alguien del despacho escribe de
    verdad en el hilo.
  - Con sesión iniciada es el **hilo interno permanente** del cliente con el
    despacho — la misma burbuja, ahora conversación real de dos lados.

## 7. Seguridad (importante)

La app maneja **SSN y datos bancarios de EE. UU.** RLS limita las lecturas al
dueño y al staff. Para producción:

- Cifra columnas sensibles (Supabase Vault / pgsodium).
- Revisa IRS Pub. 4557 y la FTC Safeguards Rule.
- Considera **no** pedir SSN/banco en el formulario público anónimo.
- El `business_intake` incluye usuario/contraseña/PIN de los portales
  estatales del negocio, tal como el formulario original del despacho. Vale la
  pena decidir con el cliente si esos campos deben seguir existiendo o
  moverse a un gestor de credenciales.
- **Conversaciones anónimas.** Guardan lo que la gente escribe sin haber
  aceptado nada. El visitante no tiene permiso de lectura sobre las tablas: su
  navegador guarda un `visitor_token` aleatorio y todo pasa por funciones
  `security definer` que lo exigen. `chat_purge_anonymous(90)` borra las que
  llevan 90 días muertas y no se convirtieron en lead; conviene programarla
  con pg_cron.
- **Fotos de identificaciones y tarjetas de SSN.** El bucket `intake-docs` es
  privado, cada cliente escribe sólo en su carpeta y los archivos se sirven con
  URL firmada de 10 minutos — nunca hay URL pública. Aun así es el dato más
  sensible del sistema: define con el cliente cuánto tiempo se conservan y quién
  del staff debe poder verlos, y considera limitar el acceso a `admin` en vez de
  a todo el staff si el equipo crece.
- Los adjuntos sólo son **bloqueantes con sesión iniciada**. En el formulario
  público anónimo se piden igual, pero se permite enviar avisando de que la
  declaración no queda completa — para no perder al prospecto. Si prefieres
  exigirlos siempre, es el getter `documentsBlockSubmit` de
  `client-profile-form.component.ts`.
- Si compartiste la `sb_secret_...` en algún chat, **regenérala** en Supabase.

## 8. Pendiente / próximos pasos

- Poner las llaves reales del proyecto Supabase de Qualitech en
  `environment.ts` / `environment.development.ts` y correr los SQL.
- Nombrar al primer `super_admin` y, si quieres invitaciones desde la app,
  desplegar la Edge Function `admin-users`.
- Que el cliente valide con su asesor legal el texto de
  **Privacidad y Términos** (`legal.*` en los archivos i18n): está redactado a
  partir de la política publicada en su sitio, no copiado literalmente.
- Cifrado de columnas sensibles.
- Notificaciones por correo en cambios de estado del proceso.
- Tests unitarios (Karma/Jasmine ya configurado).
