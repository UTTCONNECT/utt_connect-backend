import { SetMetadata } from '@nestjs/common';
import { RbacPermissionCode } from '../constants/rbac.constants';

export const PERMISSIONS_KEY = 'rbac:permissions';

/**
 * Exige que el usuario autenticado tenga al menos uno de los permisos
 * indicados. El rol `admin` siempre tiene acceso.
 */
export const RequirePermissions = (...permissions: RbacPermissionCode[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
