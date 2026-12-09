import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolesGuard } from './roles.guard';

function buildContext(user?: unknown): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => class TestController {},
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

function buildReflector(requiredRoles?: string[]): Reflector {
  return {
    getAllAndOverride: jest.fn().mockReturnValue(requiredRoles),
  } as unknown as Reflector;
}

describe('RolesGuard', () => {
  it('permite el paso cuando la ruta no exige roles', () => {
    const guard = new RolesGuard(buildReflector(undefined));

    expect(guard.canActivate(buildContext(undefined))).toBe(true);
  });

  it('permite el paso cuando la lista de roles está vacía', () => {
    const guard = new RolesGuard(buildReflector([]));

    expect(guard.canActivate(buildContext(undefined))).toBe(true);
  });

  it('rechaza la petición si no hay usuario autenticado', () => {
    const guard = new RolesGuard(buildReflector(['reader']));

    expect(() => guard.canActivate(buildContext(undefined))).toThrow(
      UnauthorizedException,
    );
  });

  it('permite el paso si el usuario tiene uno de los roles exigidos', () => {
    const guard = new RolesGuard(buildReflector(['reader', 'department']));
    const context = buildContext({ id: 'u1', roles: ['department'] });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('permite el paso al administrador aunque no tenga el rol exigido', () => {
    const guard = new RolesGuard(buildReflector(['department']));
    const context = buildContext({ id: 'u1', roles: ['admin'] });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('rechaza la petición si el usuario no tiene el rol exigido', () => {
    const guard = new RolesGuard(buildReflector(['admin']));
    const context = buildContext({ id: 'u1', roles: ['reader'] });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
