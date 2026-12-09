/**
 * Forma mínima del usuario autenticado que consumen los guards del RBAC.
 * El guard de autenticación (JWT) es responsable de poblar `request.user`.
 */
export interface RbacUser {
  id: string;
  email?: string;
  roles?: string[];
  permissions?: string[];
}

export interface RequestWithRbacUser {
  user?: RbacUser;
}
