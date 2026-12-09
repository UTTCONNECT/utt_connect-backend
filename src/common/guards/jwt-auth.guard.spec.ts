import { UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let guard: JwtAuthGuard;
  let jwtService: { verifyAsync: jest.Mock };
  let reflector: { getAllAndOverride: jest.Mock };
  let sessions: { isActive: jest.Mock };

  const contextFor = (request: Record<string, unknown>) =>
    ({
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => request,
      }),
    }) as never;

  beforeEach(() => {
    jwtService = { verifyAsync: jest.fn() };
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    sessions = { isActive: jest.fn().mockResolvedValue(true) };
    guard = new JwtAuthGuard(
      jwtService as never,
      reflector as never,
      sessions as never,
    );
  });

  it('permite rutas marcadas como públicas', async () => {
    reflector.getAllAndOverride.mockReturnValueOnce(true);

    await expect(guard.canActivate(contextFor({}))).resolves.toBe(true);
    expect(jwtService.verifyAsync).not.toHaveBeenCalled();
    expect(sessions.isActive).not.toHaveBeenCalled();
  });

  it('rechaza peticiones sin token', async () => {
    await expect(
      guard.canActivate(contextFor({ headers: {} })),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza tokens inválidos', async () => {
    jwtService.verifyAsync.mockRejectedValueOnce(new Error('invalid'));

    await expect(
      guard.canActivate(
        contextFor({ headers: { authorization: 'Bearer bad' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza un JWT cuya sesión fue revocada o expiró', async () => {
    jwtService.verifyAsync.mockResolvedValueOnce({
      sub: 'user-1',
      jti: 'jti-1',
      email: 'alguien@utt.edu.mx',
      roles: ['lector'],
    });
    sessions.isActive.mockResolvedValueOnce(false);

    await expect(
      guard.canActivate(
        contextFor({ headers: { authorization: 'Bearer good' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza un JWT sin identificador de sesión', async () => {
    jwtService.verifyAsync.mockResolvedValueOnce({
      sub: 'user-1',
      email: 'alguien@utt.edu.mx',
      roles: ['lector'],
    });

    await expect(
      guard.canActivate(
        contextFor({ headers: { authorization: 'Bearer good' } }),
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('asigna el usuario verificado al request', async () => {
    const request: Record<string, unknown> = {
      headers: { authorization: 'Bearer good' },
    };
    jwtService.verifyAsync.mockResolvedValueOnce({
      sub: 'user-1',
      jti: 'jti-1',
      email: 'alguien@utt.edu.mx',
      roles: ['lector'],
    });

    await expect(guard.canActivate(contextFor(request))).resolves.toBe(true);
    expect(sessions.isActive).toHaveBeenCalledWith('jti-1', 'user-1');
    expect(request.user).toEqual({
      sub: 'user-1',
      jti: 'jti-1',
      email: 'alguien@utt.edu.mx',
      roles: ['lector'],
    });
  });
});
