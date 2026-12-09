import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import {
  RbacUser,
  RequestWithRbacUser,
} from '../interfaces/rbac-user.interface';

/**
 * Inyecta el usuario autenticado (o una de sus propiedades) en el handler.
 * El guard de autenticación debe haber poblado `request.user` previamente.
 */
export const CurrentUser = createParamDecorator(
  (property: keyof RbacUser | undefined, ctx: ExecutionContext) => {
    const request = ctx.switchToHttp().getRequest<RequestWithRbacUser>();
    const user = request.user;

    if (!user) {
      return undefined;
    }

    return property ? user[property] : user;
  },
);
