/**
 * Códigos de rol administrados por el módulo RBAC.
 * Coinciden con `roles.code`.
 */
export const RBAC_ROLES = {
  READER: 'reader',
  DEPARTMENT: 'department',
  ADMIN: 'admin',
} as const;

export type RbacRoleCode = (typeof RBAC_ROLES)[keyof typeof RBAC_ROLES];

/**
 * Catálogo de permisos de la plataforma. Coinciden con `permissions.code`.
 */
export const RBAC_PERMISSIONS = {
  POSTS_READ: 'posts:read',
  POSTS_CREATE: 'posts:create',
  POSTS_UPDATE_OWN: 'posts:update:own',
  POSTS_DELETE_OWN: 'posts:delete:own',
  POSTS_MODERATE: 'posts:moderate',
  CHAT_START: 'chat:start',
  CHAT_RESPOND: 'chat:respond',
  CHAT_READ: 'chat:read',
  DEPARTMENTS_READ: 'departments:read',
  DEPARTMENTS_MANAGE: 'departments:manage',
  USERS_READ: 'users:read',
  USERS_MANAGE: 'users:manage',
  RBAC_MANAGE: 'rbac:manage',
  AUDIT_READ: 'audit:read',
  FILES_UPLOAD: 'files:upload',
  NOTIFICATIONS_READ: 'notifications:read',
} as const;

export type RbacPermissionCode =
  (typeof RBAC_PERMISSIONS)[keyof typeof RBAC_PERMISSIONS];

export interface RbacRoleDefinition {
  code: RbacRoleCode;
  name: string;
  description: string;
  permissions: RbacPermissionCode[];
}

export interface RbacPermissionDefinition {
  code: RbacPermissionCode;
  description: string;
}

export const RBAC_PERMISSION_DEFINITIONS: RbacPermissionDefinition[] = [
  {
    code: RBAC_PERMISSIONS.POSTS_READ,
    description: 'Consultar publicaciones del muro de avisos.',
  },
  {
    code: RBAC_PERMISSIONS.POSTS_CREATE,
    description: 'Crear publicaciones institucionales.',
  },
  {
    code: RBAC_PERMISSIONS.POSTS_UPDATE_OWN,
    description: 'Editar publicaciones propias del departamento.',
  },
  {
    code: RBAC_PERMISSIONS.POSTS_DELETE_OWN,
    description: 'Eliminar publicaciones propias del departamento.',
  },
  {
    code: RBAC_PERMISSIONS.POSTS_MODERATE,
    description: 'Moderar cualquier publicación del muro.',
  },
  {
    code: RBAC_PERMISSIONS.CHAT_START,
    description: 'Iniciar conversaciones con departamentos.',
  },
  {
    code: RBAC_PERMISSIONS.CHAT_RESPOND,
    description: 'Responder conversaciones de atención.',
  },
  {
    code: RBAC_PERMISSIONS.CHAT_READ,
    description: 'Consultar conversaciones propias.',
  },
  {
    code: RBAC_PERMISSIONS.DEPARTMENTS_READ,
    description: 'Consultar el directorio de departamentos.',
  },
  {
    code: RBAC_PERMISSIONS.DEPARTMENTS_MANAGE,
    description: 'Crear, editar y eliminar departamentos.',
  },
  {
    code: RBAC_PERMISSIONS.USERS_READ,
    description: 'Consultar usuarios de la plataforma.',
  },
  {
    code: RBAC_PERMISSIONS.USERS_MANAGE,
    description: 'Administrar cuentas y estados de usuario.',
  },
  {
    code: RBAC_PERMISSIONS.RBAC_MANAGE,
    description: 'Administrar roles, permisos y asignaciones.',
  },
  {
    code: RBAC_PERMISSIONS.AUDIT_READ,
    description: 'Consultar registros de auditoría y sesiones.',
  },
  {
    code: RBAC_PERMISSIONS.FILES_UPLOAD,
    description: 'Subir archivos adjuntos.',
  },
  {
    code: RBAC_PERMISSIONS.NOTIFICATIONS_READ,
    description: 'Consultar el centro de notificaciones.',
  },
];

export const RBAC_ROLE_DEFINITIONS: RbacRoleDefinition[] = [
  {
    code: RBAC_ROLES.READER,
    name: 'Lector',
    description:
      'Consulta avisos, aplica filtros y puede iniciar conversaciones con departamentos.',
    permissions: [
      RBAC_PERMISSIONS.POSTS_READ,
      RBAC_PERMISSIONS.CHAT_START,
      RBAC_PERMISSIONS.CHAT_READ,
      RBAC_PERMISSIONS.DEPARTMENTS_READ,
      RBAC_PERMISSIONS.FILES_UPLOAD,
      RBAC_PERMISSIONS.NOTIFICATIONS_READ,
    ],
  },
  {
    code: RBAC_ROLES.DEPARTMENT,
    name: 'Departamento',
    description:
      'Administra las publicaciones del departamento y atiende las conversaciones recibidas.',
    permissions: [
      RBAC_PERMISSIONS.POSTS_READ,
      RBAC_PERMISSIONS.POSTS_CREATE,
      RBAC_PERMISSIONS.POSTS_UPDATE_OWN,
      RBAC_PERMISSIONS.POSTS_DELETE_OWN,
      RBAC_PERMISSIONS.CHAT_RESPOND,
      RBAC_PERMISSIONS.CHAT_READ,
      RBAC_PERMISSIONS.DEPARTMENTS_READ,
      RBAC_PERMISSIONS.FILES_UPLOAD,
      RBAC_PERMISSIONS.NOTIFICATIONS_READ,
    ],
  },
  {
    code: RBAC_ROLES.ADMIN,
    name: 'Administrador',
    description:
      'Gestiona departamentos, cuentas, usuarios, roles y la auditoría del sistema.',
    permissions: [...RBAC_PERMISSION_DEFINITIONS.map((item) => item.code)],
  },
];
