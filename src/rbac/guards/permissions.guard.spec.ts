import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './permissions.guard';

function buildContext(user?: unknown): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => class TestController {},
    switchToHttp: () => ({
      getRequest: () => ({ user }),
    }),
  } as unknown as ExecutionContext;
}

function buildReflector(requiredPermissions?: string[]): Reflector {
  return {
    getAllAndOverride: jest.fn().mockReturnValue(requiredPermissions),
  } as unknown as Reflector;
}

describe('PermissionsGuard', () => {
  it('permite el paso cuando la ruta no exige permisos', () => {
    const guard = new PermissionsGuard(buildReflector(undefined));

    expect(guard.canActivate(buildContext(undefined))).toBe(true);
  });

  it('rechaza la petición si no hay usuario autenticado', () => {
    const guard = new PermissionsGuard(buildReflector(['rbac:manage']));

    expect(() => guard.canActivate(buildContext(undefined))).toThrow(
      UnauthorizedException,
    );
  });

  it('permite el paso si el usuario tiene uno de los permisos exigidos', () => {
    const guard = new PermissionsGuard(
      buildReflector(['users:read', 'rbac:manage']),
    );
    const context = buildContext({
      id: 'u1',
      roles: ['admin'],
      permissions: ['rbac:manage'],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('permite el paso al administrador aunque no tenga el permiso listado', () => {
    const guard = new PermissionsGuard(buildReflector(['audit:read']));
    const context = buildContext({
      id: 'u1',
      roles: ['admin'],
      permissions: [],
    });

    expect(guard.canActivate(context)).toBe(true);
  });

  it('rechaza la petición si el usuario no tiene el permiso exigido', () => {
    const guard = new PermissionsGuard(buildReflector(['rbac:manage']));
    const context = buildContext({
      id: 'u1',
      roles: ['reader'],
      permissions: ['posts:read'],
    });

    expect(() => guard.canActivate(context)).toThrow(ForbiddenException);
  });
});
