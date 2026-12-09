# UTT Connect — Backend

API REST y WebSocket (Socket.io) para UTT Connect, construida con NestJS,
TypeORM y PostgreSQL. La autenticación usa enlaces mágicos de Firebase
Authentication y la API emite su propio JWT.

## Requisitos

- Node.js 20+
- PostgreSQL 14+ con extensiones `citext` y `pgcrypto` (las habilita
  `001_auth.sql`)
- Proyecto Firebase con Authentication por correo electrónico habilitado
  (o el emulador de Firebase Auth)

## Configuración

```bash
npm install
cp .env.example .env
# Edita .env con tus credenciales de PostgreSQL y Firebase
```

Variables principales:

| Variable | Descripción |
| --- | --- |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Conexión PostgreSQL |
| `JWT_SECRET` | Secreto de firma del JWT (mínimo 32 caracteres) |
| `JWT_EXPIRES_IN` | Vigencia del JWT (por defecto `1h`) |
| `FIREBASE_PROJECT_ID` | Proyecto de Firebase |
| `FIREBASE_AUTH_EMULATOR_HOST` | Host del emulador (`127.0.0.1:9099`) |
| `FIREBASE_WEB_API_KEY` | Clave web para enviar el correo del enlace mágico |
| `FRONTEND_URL` | URL del frontend para el enlace de continuación |
| `MAGIC_LINK_TTL_MINUTES` | Vigencia del enlace (10–15 minutos, ADR-001) |
| `ALLOWED_EMAIL_DOMAINS` | Dominios institucionales permitidos, separados por coma y sin `@` (por defecto `uttcampus.edu.mx,utt.edu.mx`) |
| `MAX_ACTIVE_SESSIONS` | Sesiones concurrentes por usuario (por defecto `2`; el tercer inicio de sesión se rechaza) |

> El anteproyecto menciona `@utt.edu.mx` y `@uttcampus.edu.mx` sin confirmar
> el dominio oficial. Mientras se define, la API acepta ambos; para restringir
> el acceso basta con ajustar `ALLOWED_EMAIL_DOMAINS` (sin recompilar).

## Base de datos

Aplica primero las migraciones de `DOCUMENTATION/db/migrations` y después
las de `db/migrations` (ver `db/migrations/README.md`).

## Ejecutar

```bash
npm run start:dev     # desarrollo con recarga
npm run build         # compilar a dist/
npm run start:prod    # producción (requiere build)
```

La API queda en `http://localhost:3000`. El endpoint `GET /health` verifica
la conexión a PostgreSQL.

## Pruebas

```bash
npm run lint
npm run test
npm run test:e2e
npm run build
```

Las pruebas unitarias mockean los repositorios de TypeORM y no requieren
base de datos. Las pruebas e2e levantan módulos de Nest con dependencias
simuladas para validar el pipeline HTTP (guards, validación, códigos de
estado) sin una base de datos real.

## Endpoints principales

| Método | Ruta | Descripción |
| --- | --- | --- |
| `GET` | `/` | Información de la API |
| `GET` | `/health` | Estado del API y PostgreSQL |
| `POST` | `/auth/magic-link` | Solicitar enlace mágico (público) |
| `POST` | `/auth/verify` | Verificar ID token de Firebase y emitir JWT |
| `GET` | `/auth/me` | Datos y permisos del usuario autenticado |
| `POST` | `/auth/logout` | Cierra la sesión actual y revoca su JWT |
| `GET/PATCH` | `/users/me` | Perfil propio |
| `GET` | `/users` | Listar usuarios (admin) |
| `POST` | `/users` | Pre-registrar cuenta institucional (admin) |
| `PATCH` | `/users/:id/status` | Cambiar estado (admin) |
| `DELETE` | `/users/:id` | Baja lógica (admin) |
| `GET` | `/rbac/roles`, `/rbac/permissions` | Catálogos RBAC |
| `POST/PUT` | `/rbac/...` | Gestión de roles y permisos |
| `GET` | `/departments` | Departamentos (público) |
| `POST/PATCH/DELETE` | `/departments/...` | Gestión (admin) |
| `GET` | `/announcements` | Avisos publicados (público) |
| `POST/PATCH/DELETE` | `/announcements/...` | Publicar/gestionar avisos |
| `GET` | `/notifications` | Bandeja del usuario |
| `POST` | `/notifications/device-tokens` | Registrar token FCM |
| `POST` | `/notifications/send` | Enviar notificación puntual (admin) |
| `POST` | `/notifications/broadcast` | Enviar a todos los activos (admin) |
| `GET` | `/chat/conversations` | Conversaciones del usuario |
| `POST` | `/chat/conversations` | Iniciar chat con un departamento |
| `GET/POST` | `/chat/conversations/:id/messages` | Leer/enviar mensajes |
| `POST` | `/chat/conversations/:id/read` | Marcar como leído |
| `POST` | `/uploads` | Subir adjunto de chat (máx. 10 MB, autenticado) |
| `GET` | `/audit/events` | Consultar auditoría (admin) |

WebSocket: namespace `/chat`, token en `auth.token` o cabecera
`Authorization: Bearer <jwt>`. Eventos: `chat:join`, `chat:message`,
`chat:typing`, `chat:error`.

## Seguridad

- `JwtAuthGuard` protege todas las rutas salvo las marcadas con `@Public()`.
- Cada JWT incluye un `jti` asociado a una fila de `user_sessions`; el guard
  rechaza tokens cuya sesión fue revocada (logout) o expiró.
- `PermissionsGuard` valida permisos `modulo.accion` contra la base de datos.
- `ThrottlerGuard` limita la tasa global; los endpoints de autenticación
  tienen límites más estrictos.
- Los errores de auditoría nunca interrumpen el flujo principal: se
  registran en el log.
- Ningún secreto se versiona; `.env` está ignorado por Git.

### Sesiones concurrentes

Conforme a ADR-001 se permiten como máximo `MAX_ACTIVE_SESSIONS` (2) sesiones
activas por usuario. `POST /auth/verify` crea la sesión y, si ya hay dos
vigentes, responde **409 Conflict** con el mensaje
`Límite de 2 sesiones activas alcanzado.` Las sesiones existentes no se
expulsan. `POST /auth/logout` revoca solo la sesión del token usado.
