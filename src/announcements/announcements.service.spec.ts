import { ForbiddenException } from '@nestjs/common';
import { AnnouncementsService } from './announcements.service';

describe('AnnouncementsService', () => {
  let service: AnnouncementsService;
  let announcements: {
    findOneBy: jest.Mock;
    findBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
  };
  let departments: { findBy: jest.Mock };
  let users: { findBy: jest.Mock };
  let departmentsService: {
    findOne: jest.Mock;
    isManager: jest.Mock;
  };
  let rbac: { hasPermission: jest.Mock };
  let notifications: { broadcast: jest.Mock };
  let audit: { record: jest.Mock };

  beforeEach(() => {
    announcements = {
      findOneBy: jest.fn(),
      findBy: jest.fn().mockResolvedValue([]),
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
      softDelete: jest.fn(),
    };
    departments = { findBy: jest.fn().mockResolvedValue([]) };
    users = { findBy: jest.fn().mockResolvedValue([]) };
    departmentsService = {
      findOne: jest.fn().mockResolvedValue({ id: 'dep-1', name: 'TI' }),
      isManager: jest.fn().mockResolvedValue(false),
    };
    rbac = { hasPermission: jest.fn().mockResolvedValue(false) };
    notifications = { broadcast: jest.fn().mockResolvedValue({}) };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new AnnouncementsService(
      announcements as never,
      departments as never,
      users as never,
      departmentsService as never,
      rbac as never,
      notifications as never,
      audit as never,
    );
  });

  it('solo permite publicar al departamento responsable o a moderación', async () => {
    await expect(
      service.create(
        {
          departmentId: 'dep-1',
          title: 'Aviso',
          body: 'Contenido',
        },
        'user-1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('permite publicar al gestor del departamento y notifica', async () => {
    departmentsService.isManager.mockResolvedValueOnce(true);
    const savedAnnouncement = {
      id: 'ann-1',
      departmentId: 'dep-1',
      authorUserId: 'user-1',
      title: 'Aviso',
      body: 'Contenido',
      attachments: [],
      publishedAt: new Date(),
      updatedAt: new Date(),
    };
    announcements.save.mockResolvedValueOnce(savedAnnouncement);
    announcements.findOneBy.mockResolvedValueOnce(savedAnnouncement);

    const created = await service.create(
      {
        departmentId: 'dep-1',
        title: 'Aviso',
        body: 'Contenido',
      },
      'user-1',
    );

    expect(created.id).toBe('ann-1');
    expect(notifications.broadcast).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ eventTypeCode: 'announcement.created' }),
    );
  });

  it('impide editar avisos de otros sin moderación', async () => {
    announcements.findOneBy.mockResolvedValueOnce({
      id: 'ann-1',
      authorUserId: 'otro',
      departmentId: 'dep-1',
    });

    await expect(
      service.update('ann-1', { title: 'Cambio' }, 'user-1'),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
