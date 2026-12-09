import { SetMetadata } from '@nestjs/common';

export const PERMISSIONS_KEY = 'permissions';

/**
 * Exige que el usuario autenticado tenga TODOS los permisos indicados.
 * Los códigos siguen la convención `<modulo>.<accion>` del seed SQL.
 */
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
