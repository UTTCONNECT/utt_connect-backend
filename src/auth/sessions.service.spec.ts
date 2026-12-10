import { ConflictException } from '@nestjs/common';
import { SessionsService } from './sessions.service';

describe('SessionsService', () => {
  let service: SessionsService;
  let manager: {
    query: jest.Mock;
    count: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let repository: {
    count: jest.Mock;
    update: jest.Mock;
  };
  let dataSource: {
    transaction: jest.Mock;
    getRepository: jest.Mock;
  };
  let config: { get: jest.Mock };

  const ctx = { ip: '127.0.0.1', userAgent: 'jest' };
  const expiresAt = new Date(Date.now() + 60 * 60_000);

  beforeEach(() => {
    manager = {
      query: jest.fn().mockResolvedValue([]),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn((_entity: unknown, value: unknown) => value),
      save: jest.fn((value: unknown) => Promise.resolve(value)),
    };
    repository = {
      count: jest.fn().mockResolvedValue(0),
      update: jest.fn().mockResolvedValue({ affected: 1 }),
    };
    dataSource = {
      transaction: jest.fn((callback: (m: typeof manager) => unknown) =>
        callback(manager),
      ),
      getRepository: jest.fn().mockReturnValue(repository),
    };
    config = {
      get: jest.fn((key: string) =>
        key === 'auth.maxActiveSessions' ? 2 : undefined,
      ),
    };

    service = new SessionsService(dataSource as never, config as never);
  });

  it('crea una sesión cuando hay menos de dos activas', async () => {
    manager.count.mockResolvedValueOnce(1);

    const session = await service.create('user-1', ctx, expiresAt);

    expect(manager.query).toHaveBeenCalledWith(
      expect.stringContaining('pg_advisory_xact_lock'),
      ['user-1'],
    );
    expect(session).toEqual(
      expect.objectContaining({
        userId: 'user-1',
        sourceIp: '127.0.0.1',
        userAgent: 'jest',
        expiresAt,
      }),
    );
    expect(session.jti).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
    expect(manager.save).toHaveBeenCalled();
  });

  it('rechaza el tercer inicio de sesión sin expulsar las existentes', async () => {
    manager.count.mockResolvedValueOnce(2);

    await expect(
      service.create('user-1', ctx, expiresAt),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(manager.save).not.toHaveBeenCalled();
  });

  it('considera activa solo una sesión no revocada y vigente', async () => {
    repository.count.mockResolvedValueOnce(1);

    await expect(service.isActive('jti-1', 'user-1')).resolves.toBe(true);
    expect(repository.count).toHaveBeenCalled();
    const countCalls = repository.count.mock.calls as unknown as Array<
      [{ where: { jti: string; userId: string } }]
    >;
    expect(countCalls[0][0].where).toMatchObject({
      jti: 'jti-1',
      userId: 'user-1',
    });
  });

  it('trata como inactiva una sesión revocada o sin datos', async () => {
    repository.count.mockResolvedValueOnce(0);

    await expect(service.isActive('jti-1', 'user-1')).resolves.toBe(false);
    await expect(service.isActive('', 'user-1')).resolves.toBe(false);
  });

  it('revoca la sesión al cerrar sesión', async () => {
    await service.revoke('jti-1');

    expect(repository.update).toHaveBeenCalled();
    const updateCall = repository.update.mock.calls[0] as [
      Record<string, unknown>,
      Record<string, unknown>,
    ];
    expect(updateCall[0]).toMatchObject({ jti: 'jti-1' });
    expect(updateCall[1]).toMatchObject({ revokedReason: 'logout' });
    expect(updateCall[1].revokedAt).toBeInstanceOf(Date);
  });
});
