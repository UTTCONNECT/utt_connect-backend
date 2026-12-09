import { SetMetadata } from '@nestjs/common';
import { RbacRoleCode } from '../constants/rbac.constants';

export const ROLES_KEY = 'rbac:roles';

/**
 * Exige que el usuario autenticado tenga alguno de los roles indicados.
 * El rol `admin` siempre tiene acceso.
 */
export const Roles = (...roles: RbacRoleCode[]) =>
  SetMetadata(ROLES_KEY, roles);
