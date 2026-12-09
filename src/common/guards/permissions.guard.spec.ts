import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { PermissionsGuard } from './permissions.guard';
import { PERMISSIONS_KEY } from '../decorators/permissions.decorator';

describe('PermissionsGuard', () => {
  let guard: PermissionsGuard;
  let reflector: { getAllAndOverride: jest.Mock };
  let rbacService: { getEffectivePermissions: jest.Mock };

  const contextFor = (user?: { sub: string }) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user }),
      }),
    }) as never;

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn() };
    rbacService = { getEffectivePermissions: jest.fn() };
    guard = new PermissionsGuard(reflector as never, rbacService as never);
  });

  it('permite rutas sin permisos requeridos', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(undefined);

    await expect(guard.canActivate(contextFor())).resolves.toBe(true);
  });

  it('exige usuario autenticado', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(['avisos.crear']);

    await expect(guard.canActivate(contextFor())).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rechaza permisos faltantes', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(['avisos.crear']);
    rbacService.getEffectivePermissions.mockResolvedValueOnce([]);

    await expect(
      guard.canActivate(contextFor({ sub: 'user-1' })),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('permite cuando se tienen todos los permisos', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce([
      'avisos.crear',
      'chat.iniciar',
    ]);
    rbacService.getEffectivePermissions.mockResolvedValueOnce([
      'avisos.crear',
      'chat.iniciar',
    ]);

    await expect(
      guard.canActivate(contextFor({ sub: 'user-1' })),
    ).resolves.toBe(true);
    expect(reflector.getAllAndOverride).toHaveBeenCalledWith(
      PERMISSIONS_KEY,
      expect.any(Array),
    );
  });
});
