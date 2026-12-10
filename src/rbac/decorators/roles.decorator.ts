import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'roles';

/**
 * Exige que el usuario autenticado tenga al menos uno de los roles indicados.
 * El rol `administrador` siempre pasa la validación.
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
