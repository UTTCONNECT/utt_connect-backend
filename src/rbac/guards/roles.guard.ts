import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface';
import { RBAC_ROLE_CODES } from '../constants/rbac.constants';
import { ROLES_KEY } from '../decorators/roles.decorator';

/**
 * Guard complementario al `PermissionsGuard` global. Permite restringir una
 * ruta a roles concretos sin depender de un permiso específico.
 *
 * Debe ejecutarse después del `JwtAuthGuard`, que es quien puebla
 * `request.user` con el payload del JWT.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const required = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (!required?.length) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();

    const user = request.user;

    if (!user?.sub) {
      throw new UnauthorizedException('Falta el token de acceso');
    }

    const roles = user.roles ?? [];

    if (roles.includes(RBAC_ROLE_CODES.ADMIN)) {
      return true;
    }

    if (!required.some((role) => roles.includes(role))) {
      throw new ForbiddenException(
        `No tienes el rol requerido (${required.join(', ')})`,
      );
    }

    return true;
  }
}
