import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RBAC_ROLES } from '../constants/rbac.constants';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';
import { RequestWithRbacUser } from '../interfaces/rbac-user.interface';

/**
 * Guard basado en permisos. Debe ejecutarse después del guard de
 * autenticación que puebla `request.user`.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context.switchToHttp().getRequest<RequestWithRbacUser>();
    const user = request.user;

    if (!user) {
      throw new UnauthorizedException('Usuario no autenticado');
    }

    const userRoles = user.roles ?? [];

    if (userRoles.includes(RBAC_ROLES.ADMIN)) {
      return true;
    }

    const userPermissions = user.permissions ?? [];
    const allowed = requiredPermissions.some((permission) =>
      userPermissions.includes(permission),
    );

    if (!allowed) {
      throw new ForbiddenException(
        'No cuentas con los permisos requeridos para esta operación',
      );
    }

    return true;
  }
}
