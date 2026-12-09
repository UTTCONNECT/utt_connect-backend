# Módulo RBAC — UTT Connect Backend

Control de acceso basado en roles sobre NestJS + TypeORM + PostgreSQL. Esta
rama (`feature/backend-complete`) ya integra el RBAC con autenticación,
usuarios, departamentos, anuncios, chat y auditoría; este documento describe
el estado final y las piezas añadidas para completar el módulo.

## Estructura

```text
src/rbac/
├── constants/
│   └── rbac.constants.ts          # códigos canónicos y catálogo base
├── decorators/
│   └── roles.decorator.ts         # @Roles()
├── dto/
│   ├── query-rbac.dto.ts          # búsqueda + paginación
│   └── set-role-permissions.dto.ts
├── entities/
│   ├── dtos/                      # create/update de roles y permisos
│   ├── permission.entity.ts
│   ├── role-permission.entity.ts
│   ├── role.entity.ts
│   └── user-role.entity.ts
├── guards/
│   └── roles.guard.ts             # restricción por rol (complementario)
├── rbac.controller.ts
├── rbac.module.ts
├── rbac.seed.service.ts           # siembra idempotente del catálogo
├── rbac.service.ts
└── index.ts
```

## Roles y permisos

Los códigos son los que ya usan los módulos del backend y las migraciones SQL
de `DOCUMENTATION` (`001_auth.sql`, `002_seed_permissions.sql`).

| Rol           | Código          | Uso                                                                                 |
| ------------- | --------------- | ----------------------------------------------------------------------------------- |
| Lector        | `lector`        | Rol base; se asigna automáticamente al iniciar sesión si el usuario no tiene roles. |
| Departamento  | `departamento`  | Gestor de departamento; publica avisos y atiende chat.                              |
| Administrador | `administrador` | Administración completa; omite la validación del `RolesGuard`.                      |

| Permiso                   | Descripción                            |
| ------------------------- | -------------------------------------- |
| `avisos.crear`            | Crear avisos institucionales           |
| `avisos.moderar`          | Moderar cualquier aviso                |
| `chat.iniciar`            | Iniciar conversaciones                 |
| `departamentos.gestionar` | Administrar departamentos y gestores   |
| `usuarios.gestionar`      | Administrar usuarios, roles y permisos |
| `auditoria.ver`           | Consultar auditoría                    |

## Endpoints

Todas las rutas requieren JWT válido. Las operaciones de escritura exigen el
permiso `usuarios.gestionar`.

### Roles

| Método   | Ruta                                      | Descripción                                         |
| -------- | ----------------------------------------- | --------------------------------------------------- |
| `GET`    | `/rbac/roles`                             | Catálogo completo ordenado por código               |
| `GET`    | `/rbac/roles/search?search=&page=&limit=` | Búsqueda paginada                                   |
| `GET`    | `/rbac/roles/:id`                         | Detalle                                             |
| `POST`   | `/rbac/roles`                             | Crear rol                                           |
| `PATCH`  | `/rbac/roles/:id`                         | Actualizar rol                                      |
| `DELETE` | `/rbac/roles/:id`                         | Eliminar rol sin usuarios asignados                 |
| `GET`    | `/rbac/roles/:id/permissions`             | Permisos del rol                                    |
| `PUT`    | `/rbac/roles/:id/permissions`             | Reemplazar permisos (`permissionIds[]`)             |
| `GET`    | `/rbac/roles/:id/users`                   | Usuarios con el rol (requiere `usuarios.gestionar`) |

### Permisos

| Método   | Ruta                                            | Descripción        |
| -------- | ----------------------------------------------- | ------------------ |
| `GET`    | `/rbac/permissions`                             | Catálogo completo  |
| `GET`    | `/rbac/permissions/search?search=&page=&limit=` | Búsqueda paginada  |
| `POST`   | `/rbac/permissions`                             | Crear permiso      |
| `PATCH`  | `/rbac/permissions/:id`                         | Actualizar permiso |
| `DELETE` | `/rbac/permissions/:id`                         | Eliminar permiso   |

### Roles por usuario

| Método   | Ruta                                | Descripción                          |
| -------- | ----------------------------------- | ------------------------------------ |
| `GET`    | `/rbac/users/:userId/roles`         | Roles asignados con expiración       |
| `POST`   | `/rbac/users/:userId/roles`         | Asignar rol (`roleId`, `expiresAt?`) |
| `DELETE` | `/rbac/users/:userId/roles/:roleId` | Revocar rol                          |
| `GET`    | `/rbac/users/:userId/authorization` | Roles y permisos efectivos           |
| `GET`    | `/rbac/users/:userId/access`        | Alias de `authorization`             |

## Guards

`PermissionsGuard` es global y valida permisos `modulo.accion` consultando la
base de datos. `RolesGuard` es complementario y se usa por ruta:

```ts
import { Roles, RolesGuard, RBAC_ROLE_CODES } from '../rbac';

@Controller('reportes')
@UseGuards(RolesGuard)
export class ReportesController {
  @Get()
  @Roles(RBAC_ROLE_CODES.DEPARTMENT, RBAC_ROLE_CODES.ADMIN)
  listar() {
    // ...
  }
}
```

`RolesGuard` debe ejecutarse después de `JwtAuthGuard`, que puebla
`request.user` con el payload del JWT (`sub`, `email`, `roles`, `jti`).

## Siembra idempotente

`RbacSeedService` se ejecuta en `onApplicationBootstrap` y completa roles,
permisos y asignaciones que falten. Nunca interrumpe el arranque: si la base
de datos no está disponible, deja un warning en el log y se reintenta en el
próximo arranque.

Las migraciones SQL siguen siendo la fuente principal del esquema y del
catálogo; el seed solo cubre el caso de una base vacía o incompleta.

## Reglas de negocio

- El rol `administrador` siempre pasa el `RolesGuard`.
- Un rol del sistema no se puede eliminar ni cambiar de código.
- No se elimina un rol con usuarios asignados.
- Al eliminar un permiso se eliminan sus asignaciones.
- No se puede asignar un rol a un usuario inexistente ni a un rol inexistente.
- Las asignaciones con `expiresAt` vencido no cuentan para el acceso efectivo.
- El acceso efectivo usa `DISTINCT` para evitar duplicados por múltiples roles.

## Pruebas

```bash
npx jest src/rbac --runInBand
npx eslint "src/rbac/**/*.ts"
npm run build
```

Las pruebas unitarias mockean TypeORM y no requieren PostgreSQL.
