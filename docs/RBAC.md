# Módulo RBAC — UTT Connect Backend

Control de acceso basado en roles (RBAC) para NestJS + TypeORM + PostgreSQL.
Forma parte del backend de UTT Connect y es la base de autorización para los
demás módulos (avisos, chat, departamentos, usuarios y auditoría).

## Estructura

```text
src/rbac/
├── constants/
│   └── rbac.constants.ts          # roles, permisos y catálogo base
├── decorators/
│   ├── current-user.decorator.ts  # @CurrentUser()
│   ├── permissions.decorator.ts   # @RequirePermissions()
│   └── roles.decorator.ts         # @Roles()
├── entities/
│   ├── dtos/                      # create/update/assign/query DTOs
│   ├── permission.entity.ts
│   ├── role-permission.entity.ts
│   ├── role.entity.ts
│   └── user-role.entity.ts
├── guards/
│   ├── permissions.guard.ts
│   └── roles.guard.ts
├── interfaces/
│   └── rbac-user.interface.ts
├── rbac.controller.ts
├── rbac.module.ts
├── rbac.seed.service.ts
├── rbac.service.ts
└── index.ts                       # barrel de exportaciones
```

## Roles del sistema

| Código       | Nombre         | Permisos base |
| ------------ | -------------- | ------------- |
| `reader`     | Lector         | Avisos, chat (iniciar/leer), departamentos, archivos, notificaciones |
| `department` | Departamento   | Avisos propios, chat (responder/leer), departamentos, archivos, notificaciones |
| `admin`      | Administrador  | Todos los permisos |

Los roles del sistema tienen `is_system = true`: no se pueden eliminar ni
cambiar de código. El catálogo se siembra automáticamente al arrancar la
aplicación mediante `RbacSeedService` (idempotente).

## Permisos

| Código | Descripción |
| ------ | ----------- |
| `posts:read` | Consultar publicaciones |
| `posts:create` | Crear publicaciones |
| `posts:update:own` | Editar publicaciones propias |
| `posts:delete:own` | Eliminar publicaciones propias |
| `posts:moderate` | Moderar cualquier publicación |
| `chat:start` | Iniciar conversaciones |
| `chat:respond` | Responder conversaciones |
| `chat:read` | Consultar conversaciones propias |
| `departments:read` | Consultar departamentos |
| `departments:manage` | Administrar departamentos |
| `users:read` | Consultar usuarios |
| `users:manage` | Administrar usuarios |
| `rbac:manage` | Administrar roles y permisos |
| `audit:read` | Consultar auditoría |
| `files:upload` | Subir archivos |
| `notifications:read` | Consultar notificaciones |

## Endpoints

Todas las rutas requieren autenticación previa (guard JWT) y están protegidas
con `RolesGuard` + `PermissionsGuard`: rol `admin` y permiso `rbac:manage`.

### Roles

| Método | Ruta | Descripción |
| ------ | ---- | ----------- |
| `GET` | `/rbac/roles` | Lista paginada (`search`, `page`, `limit`) |
| `POST` | `/rbac/roles` | Crea un rol personalizado |
| `GET` | `/rbac/roles/:id` | Detalle con permisos |
| `PATCH` | `/rbac/roles/:id` | Actualiza nombre/descripción |
| `DELETE` | `/rbac/roles/:id` | Elimina un rol sin usuarios asignados |
| `GET` | `/rbac/roles/:id/users` | Usuarios con ese rol |
| `GET` | `/rbac/roles/:id/permissions` | Permisos del rol |
| `POST` | `/rbac/roles/:id/permissions` | Asigna permisos (`permissionIds[]`) |
| `DELETE` | `/rbac/roles/:id/permissions/:permissionId` | Revoca un permiso |

### Permisos

| Método | Ruta | Descripción |
| ------ | ---- | ----------- |
| `GET` | `/rbac/permissions` | Lista paginada (`search`, `page`, `limit`) |
| `POST` | `/rbac/permissions` | Crea un permiso |
| `GET` | `/rbac/permissions/:id` | Detalle |
| `PATCH` | `/rbac/permissions/:id` | Actualiza |
| `DELETE` | `/rbac/permissions/:id` | Elimina y revoca sus asignaciones |

### Roles por usuario

| Método | Ruta | Descripción |
| ------ | ---- | ----------- |
| `GET` | `/rbac/users/:userId/roles` | Roles asignados (incluye expiración) |
| `POST` | `/rbac/users/:userId/roles` | Asigna rol (`roleId`, `expiresAt?`) |
| `DELETE` | `/rbac/users/:userId/roles/:roleId` | Revoca rol |
| `GET` | `/rbac/users/:userId/access` | Roles y permisos efectivos |

> El endpoint `GET /rbac/users/:userId/access` es el que debe consumir el
> módulo de autenticación para construir el snapshot de permisos que se
> incluye en el JWT al iniciar sesión.

## Uso de los guards

```ts
import { Controller, Post, UseGuards } from '@nestjs/common';
import {
  PermissionsGuard,
  RequirePermissions,
  Roles,
  RolesGuard,
} from '../rbac';

@Controller('posts')
@UseGuards(RolesGuard, PermissionsGuard)
export class PostsController {
  @Post()
  @Roles('department')
  @RequirePermissions('posts:create')
  create() {
    // ...
  }
}
```

Los guards leen `request.user`, que debe ser poblado por el guard de
autenticación (JWT) del módulo de auth con esta forma mínima:

```ts
interface RbacUser {
  id: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
}
```

## Integración en la aplicación

`RbacModule` requiere un `TypeOrmModule.forRoot` registrado previamente:

```ts
@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRoot({
      /* configuración de PostgreSQL */
    }),
    RbacModule,
  ],
})
export class AppModule {}
```

Al importarlo, `RbacSeedService` siembra roles y permisos en el arranque.

## Reglas de negocio implementadas

- El rol `admin` siempre pasa los guards de roles y permisos.
- Un rol del sistema no se puede eliminar ni cambiar de código.
- No se elimina un rol que tenga usuarios asignados.
- No se elimina un permiso sin revocar antes sus asignaciones (se hace en
  transacción y se informa cuántas se quitaron).
- No se puede quitar el **último administrador activo**.
- Al asignar un rol a un usuario se registra quién lo otorgó (`granted_by`).
- Las asignaciones con `expires_at` vencido no cuentan para el acceso efectivo.
- El acceso efectivo se calcula con `DISTINCT` para evitar duplicados por
  múltiples roles.

## Pruebas

```bash
# specs del módulo RBAC
npx jest src/rbac --runInBand

# lint solo del módulo RBAC
npx eslint "src/rbac/**/*.ts" "test/**/*.ts"

# build
npm run build
```

> `npm run lint` global todavía reporta errores previos en DTOs de `auth`,
> `users` y `audit` (retornos `any` en `@Transform`). Quedan fuera del alcance
> de este módulo y deben corregirse en sus ramas correspondientes.

## Decisiones y pendientes

- El catálogo de permisos vive en `rbac.constants.ts` y se siembra en BD; los
  permisos personalizados creados por API no forman parte del catálogo base.
- Los guards confían en el snapshot de roles/permisos del JWT. Si se modifican
  permisos de un usuario, el cambio aplica al renovar el token.
- La auditoría de cambios de RBAC se realizará desde el módulo `audit` cuando
  se integre (el servicio ya expone la información necesaria).
