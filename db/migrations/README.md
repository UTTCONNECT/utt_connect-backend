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
(`ON CONFLICT DO NOTHING`); las migraciones `004`–`007` crean tablas y
deben ejecutarse una sola vez sobre una base limpia.

## Pendiente

- `sessions` / tabla de sesiones concurrentes (RF-11). El ADR-001 lo deja
  explícitamente pendiente porque requiere almacenamiento de sesiones
  (tabla `user_sessions` o Redis).
