import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let users: {
    findOneBy: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
    createQueryBuilder: jest.Mock;
  };
  let rbac: {
    getAuthorization: jest.Mock;
  };
  let audit: { record: jest.Mock };

  beforeEach(() => {
    users = {
      findOneBy: jest.fn(),
      save: jest.fn(),
      softDelete: jest.fn(),
      createQueryBuilder: jest.fn(),
    };
    rbac = {
      getAuthorization: jest
        .fn()
        .mockResolvedValue({ roles: ['lector'], permissions: [] }),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new UsersService(users as never, rbac as never, audit as never);
  });

  it('no permite suspender la propia cuenta', async () => {
    users.findOneBy.mockResolvedValueOnce({
      id: 'user-1',
      statusCode: 'active',
      emailVerifiedAt: new Date(),
    });

    await expect(
      service.updateStatus('user-1', { statusCode: 'suspended' }, 'user-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('no permite activar una cuenta sin correo verificado', async () => {
    users.findOneBy.mockResolvedValueOnce({
      id: 'user-2',
      statusCode: 'pending',
      emailVerifiedAt: null,
    });

    await expect(
      service.updateStatus('user-2', { statusCode: 'active' }, 'admin-1'),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('actualiza el estado y registra auditoría', async () => {
    const user = {
      id: 'user-2',
      statusCode: 'active',
      emailVerifiedAt: new Date(),
    };
    users.findOneBy.mockResolvedValueOnce(user);
    users.save.mockResolvedValueOnce(user);

    const result = await service.updateStatus(
      'user-2',
      { statusCode: 'suspended' },
      'admin-1',
    );

    expect(result.statusCode).toBe('suspended');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'user.status_updated',
        actorUserId: 'admin-1',
        subjectUserId: 'user-2',
      }),
    );
  });

  it('incluye roles y permisos al consultar un usuario', async () => {
    users.findOneBy.mockResolvedValueOnce({ id: 'user-3' });

    const result = await service.findWithAuthorization('user-3');

    expect(result).toEqual({
      user: { id: 'user-3' },
      roles: ['lector'],
      permissions: [],
    });
  });
});
