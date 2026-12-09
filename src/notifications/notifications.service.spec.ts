import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  let service: NotificationsService;
  let notifications: {
    findAndCount: jest.Mock;
    countBy: jest.Mock;
    findOneBy: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    create: jest.Mock;
  };
  let deviceTokens: {
    find: jest.Mock;
    delete: jest.Mock;
    query: jest.Mock;
  };
  let users: { findOneBy: jest.Mock };
  let fcm: { sendToTokens: jest.Mock };
  let audit: { record: jest.Mock };

  beforeEach(() => {
    notifications = {
      findAndCount: jest.fn().mockResolvedValue([[], 0]),
      countBy: jest.fn().mockResolvedValue(2),
      findOneBy: jest.fn(),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue({ affected: 3 }),
      create: jest.fn((value: unknown) => value),
    };
    deviceTokens = {
      find: jest.fn().mockResolvedValue([{ token: 'token-1' }]),
      delete: jest.fn(),
      query: jest.fn(),
    };
    users = { findOneBy: jest.fn().mockResolvedValue({ id: 'user-1' }) };
    fcm = {
      sendToTokens: jest.fn().mockResolvedValue({
        successCount: 1,
        failureCount: 0,
        invalidTokens: [],
      }),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new NotificationsService(
      notifications as never,
      deviceTokens as never,
      users as never,
      fcm as never,
      audit as never,
    );
  });

  it('marca todas las notificaciones como leídas', async () => {
    await expect(service.markAllRead('user-1')).resolves.toEqual({
      updated: 3,
    });
  });

  it('cuenta las notificaciones no leídas', async () => {
    await expect(service.unreadCount('user-1')).resolves.toEqual({
      unread: 2,
    });
  });

  it('envía una notificación con push al dispositivo', async () => {
    const saved = {
      id: 'notif-1',
      userId: 'user-1',
      type: 'general',
      title: 'Hola',
      body: 'Mundo',
      data: {},
    };
    notifications.save.mockResolvedValueOnce(saved);

    const result = await service.sendToUser(
      { userId: 'user-1', title: 'Hola', body: 'Mundo' },
      'admin-1',
    );

    expect(fcm.sendToTokens).toHaveBeenCalledWith(
      ['token-1'],
      'Hola',
      'Mundo',
      {},
    );
    expect(result.notification).toBe(saved);
    expect(result.push.successCount).toBe(1);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ eventTypeCode: 'notification.sent' }),
    );
  });
});
