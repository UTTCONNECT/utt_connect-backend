import { ConflictException, NotFoundException } from '@nestjs/common';
import { DepartmentsService } from './departments.service';

describe('DepartmentsService', () => {
  let service: DepartmentsService;
  let departments: {
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    delete: jest.Mock;
    softDelete: jest.Mock;
  };
  let managers: {
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
    insert: jest.Mock;
    delete: jest.Mock;
  };
  let users: {
    findOneBy: jest.Mock;
    manager: { query: jest.Mock };
  };
  let rbac: {
    findRoleByCode: jest.Mock;
    assignRoleToUser: jest.Mock;
  };
  let audit: { record: jest.Mock };

  beforeEach(() => {
    departments = {
      findOneBy: jest.fn(),
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
      delete: jest.fn(),
      softDelete: jest.fn(),
    };
    managers = {
      findOneBy: jest.fn(),
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
      insert: jest.fn(),
      delete: jest.fn(),
    };
    users = {
      findOneBy: jest.fn(),
      manager: { query: jest.fn().mockResolvedValue([]) },
    };
    rbac = {
      findRoleByCode: jest.fn().mockResolvedValue(null),
      assignRoleToUser: jest.fn(),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new DepartmentsService(
      departments as never,
      managers as never,
      users as never,
      rbac as never,
      audit as never,
    );
  });

  it('rechaza nombres duplicados', async () => {
    departments.findOneBy.mockResolvedValueOnce({ id: 'existing' });

    await expect(
      service.create({ name: 'Sistemas' }, null),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('crea el departamento y audita el evento', async () => {
    departments.findOneBy.mockResolvedValueOnce(null);
    departments.save.mockResolvedValueOnce({ id: 'dep-1', name: 'Sistemas' });

    const result = await service.create(
      { name: 'Sistemas', description: 'TI' },
      'admin-1',
    );

    expect(result).toEqual({ id: 'dep-1', name: 'Sistemas' });
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'department.created',
        actorUserId: 'admin-1',
      }),
    );
  });

  it('asigna el rol departamento al gestor', async () => {
    departments.findOneBy.mockResolvedValue({
      id: 'dep-1',
      name: 'Sistemas',
    });
    users.findOneBy.mockResolvedValueOnce({ id: 'user-1' });
    managers.findOneBy.mockResolvedValueOnce(null);
    managers.save.mockResolvedValueOnce({});
    rbac.findRoleByCode.mockResolvedValueOnce({ id: 'role-dep' });

    await service.assignManager('dep-1', { userId: 'user-1' }, 'admin-1');

    expect(managers.save).toHaveBeenCalled();
    expect(rbac.assignRoleToUser).toHaveBeenCalledWith(
      { userId: 'user-1', roleId: 'role-dep' },
      'admin-1',
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'department.manager_assigned',
      }),
    );
  });

  it('rechaza quitar un gestor que no pertenece al departamento', async () => {
    managers.delete.mockResolvedValueOnce({ affected: 0 });

    await expect(
      service.removeManager('dep-1', 'user-9', 'admin-1'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('verifica si un usuario gestiona un departamento', async () => {
    const serviceWithCount = new DepartmentsService(
      departments as never,
      { countBy: jest.fn().mockResolvedValue(1) } as never,
      users as never,
      rbac as never,
      audit as never,
    );

    await expect(serviceWithCount.isManager('user-1', 'dep-1')).resolves.toBe(
      true,
    );
  });
});
