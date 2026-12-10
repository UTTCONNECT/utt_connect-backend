/**
 * Catálogo base del RBAC alineado con los códigos usados por el backend
 * (`lector`, `departamento`, `administrador` y permisos `modulo.accion`).
 *
 * La fuente definitiva del esquema sigue siendo `001_auth.sql` y
 * `002_seed_permissions.sql`; estas definiciones permiten sembrar el catálogo
 * mínimo de forma idempotente cuando la base aún no lo tiene.
 */
export const RBAC_ROLE_CODES = {
  READER: 'lector',
  DEPARTMENT: 'departamento',
  ADMIN: 'administrador',
} as const;

export type RbacRoleCode =
  (typeof RBAC_ROLE_CODES)[keyof typeof RBAC_ROLE_CODES];

export const RBAC_PERMISSION_CODES = {
  ANNOUNCEMENTS_CREATE: 'avisos.crear',
  ANNOUNCEMENTS_MODERATE: 'avisos.moderar',
  CHAT_START: 'chat.iniciar',
  DEPARTMENTS_MANAGE: 'departamentos.gestionar',
  USERS_MANAGE: 'usuarios.gestionar',
  AUDIT_VIEW: 'auditoria.ver',
} as const;

export type RbacPermissionCode =
  (typeof RBAC_PERMISSION_CODES)[keyof typeof RBAC_PERMISSION_CODES];

export interface RbacPermissionDefinition {
  code: RbacPermissionCode;
  description: string;
}

export interface RbacRoleDefinition {
  code: RbacRoleCode;
  name: string;
  description: string;
  permissions: readonly RbacPermissionCode[];
}

export const RBAC_PERMISSION_DEFINITIONS: readonly RbacPermissionDefinition[] =
  [
    {
      code: RBAC_PERMISSION_CODES.ANNOUNCEMENTS_CREATE,
      description: 'Crear avisos institucionales',
    },
    {
      code: RBAC_PERMISSION_CODES.ANNOUNCEMENTS_MODERATE,
      description: 'Moderar cualquier aviso institucional',
    },
    {
      code: RBAC_PERMISSION_CODES.CHAT_START,
      description: 'Iniciar conversaciones de chat',
    },
    {
      code: RBAC_PERMISSION_CODES.DEPARTMENTS_MANAGE,
      description: 'Administrar departamentos y sus gestores',
    },
    {
      code: RBAC_PERMISSION_CODES.USERS_MANAGE,
      description: 'Administrar usuarios, roles y permisos',
    },
    {
      code: RBAC_PERMISSION_CODES.AUDIT_VIEW,
      description: 'Consultar eventos de auditoría',
    },
  ];

const ALL_PERMISSIONS: readonly RbacPermissionCode[] = Object.values(
  RBAC_PERMISSION_CODES,
);

export const RBAC_ROLE_DEFINITIONS: readonly RbacRoleDefinition[] = [
  {
    code: RBAC_ROLE_CODES.READER,
    name: 'Lector',
    description:
      'Usuario base con acceso a los avisos publicados y al chat institucional.',
    permissions: [RBAC_PERMISSION_CODES.CHAT_START],
  },
  {
    code: RBAC_ROLE_CODES.DEPARTMENT,
    name: 'Departamento',
    description:
      'Gestor de departamento: publica avisos y atiende conversaciones.',
    permissions: [
      RBAC_PERMISSION_CODES.ANNOUNCEMENTS_CREATE,
      RBAC_PERMISSION_CODES.CHAT_START,
    ],
  },
  {
    code: RBAC_ROLE_CODES.ADMIN,
    name: 'Administrador',
    description: 'Acceso total a la administración del sistema.',
    permissions: ALL_PERMISSIONS,
  },
];
