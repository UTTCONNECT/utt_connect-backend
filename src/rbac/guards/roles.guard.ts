import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RBAC_ROLES } from '../constants/rbac.constants';
import { ROLES_KEY } from '../decorators/roles.decorator';
import { RequestWithRbacUser } from '../interfaces/rbac-user.interface';

/**
 * Guard basado en roles. Debe ejecutarse después del guard de autenticación
 * que puebla `request.user`.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<string[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredRoles || requiredRoles.length === 0) {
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

    const allowed = requiredRoles.some((role) => userRoles.includes(role));

    if (!allowed) {
      throw new ForbiddenException(
        'No cuentas con el rol requerido para esta operación',
      );
    }

    return true;
  }
}
