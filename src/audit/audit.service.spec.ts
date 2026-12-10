import { AuditService } from './audit.service';

describe('AuditService', () => {
  let service: AuditService;
  let events: {
    insert: jest.Mock;
    findAndCount: jest.Mock;
  };
  let eventTypes: {
    findAndCount: jest.Mock;
    findOneBy: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    delete: jest.Mock;
  };

  beforeEach(() => {
    events = {
      insert: jest.fn().mockResolvedValue({}),
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
    };
    eventTypes = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      findOneBy: jest.fn().mockResolvedValue(null),
      save: jest.fn(),
      create: jest.fn((value: unknown) => value),
      update: jest.fn(),
      delete: jest.fn(),
    };

    service = new AuditService(events as never, eventTypes as never);
  });

  it('registra un evento con los campos normalizados', async () => {
    await service.record({
      eventTypeCode: 'auth.login_succeeded',
      actorUserId: 'user-1',
      succeeded: true,
    });

    expect(events.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'auth.login_succeeded',
        actorUserId: 'user-1',
        succeeded: true,
        payload: {},
      }),
    );
  });

  it('no propaga errores de escritura para no romper el flujo principal', async () => {
    events.insert.mockRejectedValueOnce(new Error('db down'));

    await expect(
      service.record({
        eventTypeCode: 'auth.login_failed',
        succeeded: false,
      }),
    ).resolves.toBeUndefined();
  });

  it('pagina los eventos y calcula totalPages', async () => {
    events.findAndCount.mockResolvedValueOnce([[{ id: 'a' }], 25]);

    const result = await service.findAll({
      page: 2,
      limit: 10,
      eventTypeCode: 'auth.login_succeeded',
      succeeded: true,
    });

    expect(result).toEqual({
      data: [{ id: 'a' }],
      total: 25,
      page: 2,
      limit: 10,
      totalPages: 3,
    });
    expect(events.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        skip: 10,
        take: 10,
        where: expect.objectContaining({
          eventTypeCode: 'auth.login_succeeded',
          succeeded: true,
        }) as unknown,
      }),
    );
  });

  it('lista los tipos de evento ordenados por código', async () => {
    eventTypes.findAndCount.mockResolvedValueOnce([[{ code: 'a' }], 1]);

    const result = await service.findTypes(1, 50);

    expect(result.total).toBe(1);
    expect(eventTypes.findAndCount).toHaveBeenCalledWith(
      expect.objectContaining({ order: { code: 'ASC' } }),
    );
  });
});
