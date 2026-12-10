# Migraciones de base de datos (backend)

El esquema base (autenticación, RBAC y auditoría) vive en el repositorio
`DOCUMENTATION`:

1. `DOCUMENTATION/db/migrations/001_auth.sql`
2. `DOCUMENTATION/db/migrations/002_seed_permissions.sql`

Después se aplican, en orden, las migraciones de este directorio:

3. `003_seed_audit_event_types.sql`
4. `004_departments.sql`
5. `005_announcements.sql`
6. `006_chat.sql`
7. `007_notifications.sql`
8. `008_user_sessions.sql`

## Aplicar

```bash
psql -h localhost -U postgres -d utt_connect \
  -v ON_ERROR_STOP=1 \
  -f "ruta/a/DOCUMENTATION/db/migrations/001_auth.sql"

psql -h localhost -U postgres -d utt_connect \
  -v ON_ERROR_STOP=1 \
  -f "ruta/a/DOCUMENTATION/db/migrations/002_seed_permissions.sql"

psql -h localhost -U postgres -d utt_connect \
  -v ON_ERROR_STOP=1 \
  -f db/migrations/003_seed_audit_event_types.sql
# ... 004 a 007 en orden
```

Las migraciones `003` en adelante son idempotentes en su mayoría
(`ON CONFLICT DO NOTHING`); las migraciones `004`–`008` crean tablas y
deben ejecutarse una sola vez sobre una base limpia.

## Sesiones concurrentes

`008_user_sessions.sql` implementa RF-11: cada JWT se asocia a una fila de
`user_sessions` y se permiten como máximo dos sesiones activas por usuario.
El tercer inicio de sesión se rechaza con **409 Conflict** (ADR-001); no se
expulsa la sesión más antigua.
