import { RbacService } from './rbac.service';

describe('RbacService', () => {
  let service: RbacService;
  let dataSource: { query: jest.Mock; transaction: jest.Mock };
  let roles: {
    findOneBy: jest.Mock;
    find: jest.Mock;
  };
  let permissions: { findOneBy: jest.Mock; find: jest.Mock };
  let rolePermissions: { countBy: jest.Mock };
  let userRoles: { countBy: jest.Mock; delete: jest.Mock };
  let users: { findOneBy: jest.Mock };
  let audit: { record: jest.Mock };

  beforeEach(() => {
    dataSource = {
      query: jest.fn().mockResolvedValue([]),
      transaction: jest.fn(),
    };
    roles = {
      findOneBy: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };
    permissions = {
      findOneBy: jest.fn(),
      find: jest.fn().mockResolvedValue([]),
    };
    rolePermissions = { countBy: jest.fn().mockResolvedValue(0) };
    userRoles = {
      countBy: jest.fn().mockResolvedValue(0),
      delete: jest.fn(),
    };
    users = { findOneBy: jest.fn() };
    audit = { record: jest.fn().mockResolvedValue(undefined) };

    service = new RbacService(
      dataSource as never,
      roles as never,
      permissions as never,
      rolePermissions as never,
      userRoles as never,
      users as never,
      audit as never,
    );
  });

  it('obtiene los permisos efectivos como códigos', async () => {
    dataSource.query.mockResolvedValueOnce([
      { code: 'avisos.crear' },
      { code: 'chat.iniciar' },
    ]);

    await expect(service.getEffectivePermissions('user-1')).resolves.toEqual([
      'avisos.crear',
      'chat.iniciar',
    ]);
  });

  it('asigna el rol lector por defecto cuando el usuario no tiene roles', async () => {
    dataSource.query
      .mockResolvedValueOnce([]) // getRoles inicial
      .mockResolvedValueOnce([]) // INSERT user_roles
      .mockResolvedValueOnce([{ code: 'lector' }]); // getRoles final
    roles.findOneBy.mockResolvedValueOnce({
      id: 'role-lector',
      code: 'lector',
    });

    const result = await service.ensureDefaultRole('user-1');

    expect(result).toEqual(['lector']);
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'role.granted',
        subjectUserId: 'user-1',
      }),
    );
  });

  it('no duplica el rol por defecto si ya tiene roles', async () => {
    dataSource.query.mockResolvedValueOnce([{ code: 'departamento' }]);

    const result = await service.ensureDefaultRole('user-1');

    expect(result).toEqual(['departamento']);
    expect(roles.findOneBy).not.toHaveBeenCalled();
  });

  it('impide eliminar un rol del sistema', async () => {
    roles.findOneBy.mockResolvedValueOnce({
      id: 'role-admin',
      code: 'administrador',
      isSystem: true,
    });

    await expect(service.deleteRole('role-admin', 'admin-1')).rejects.toThrow(
      'rol del sistema',
    );
  });
});
