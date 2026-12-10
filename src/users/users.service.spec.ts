import { BadRequestException } from '@nestjs/common';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let users: {
    findOneBy: jest.Mock;
    save: jest.Mock;
    softDelete: jest.Mock;
    createQueryBuilder: jest.Mock;
    create: jest.Mock;
  };
  let departmentManagers: {
    findOneBy: jest.Mock;
    save: jest.Mock;
    create: jest.Mock;
    delete: jest.Mock;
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
      create: jest.fn((value: unknown) => value),
    };
    rbac = {
      getAuthorization: jest
        .fn()
        .mockResolvedValue({ roles: ['lector'], permissions: [] }),
    };
    departmentManagers = {
      findOneBy: jest.fn(),
      save: jest.fn(),
      create: jest.fn((value: unknown) => value),
      delete: jest.fn(),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new UsersService(
      users as never,
      departmentManagers as never,
      rbac as never,
      audit as never,
    );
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

  it('crea cuentas pendientes de verificación', async () => {
    users.findOneBy.mockResolvedValueOnce(null);
    users.save.mockImplementationOnce((value: unknown) => value);

    const result = await service.create(
      {
        email: 'nuevo@utt.edu.mx',
        displayName: 'Nuevo Gestor',
      },
      'admin-1',
    );

    expect(result.email).toBe('nuevo@utt.edu.mx');
    expect(result.statusCode).toBe('pending');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'user.created',
        actorUserId: 'admin-1',
      }),
    );
  });

  it('rechaza correos duplicados al crear cuentas', async () => {
    users.findOneBy.mockResolvedValueOnce({ id: 'user-4' });

    await expect(
      service.create({ email: 'duplicado@utt.edu.mx' }, 'admin-1'),
    ).rejects.toThrow('ya existe');
  });
});
