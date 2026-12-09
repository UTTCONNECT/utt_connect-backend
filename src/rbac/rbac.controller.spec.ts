import { QueryRbacDto } from './entities/dtos/query-rbac.dto';
import { RbacController } from './rbac.controller';
import { RbacService } from './rbac.service';

describe('RbacController', () => {
  let controller: RbacController;
  let service: {
    listRoles: jest.Mock;
    assignRoleToUser: jest.Mock;
    deletePermission: jest.Mock;
    removeRoleFromUser: jest.Mock;
    getEffectiveAccess: jest.Mock;
  };

  beforeEach(() => {
    service = {
      listRoles: jest.fn(),
      assignRoleToUser: jest.fn(),
      deletePermission: jest.fn(),
      removeRoleFromUser: jest.fn(),
      getEffectiveAccess: jest.fn(),
    };

    controller = new RbacController(service as unknown as RbacService);
  });

  it('delega el listado de roles en el servicio', () => {
    const query = { page: 1, limit: 20 } as QueryRbacDto;
    const expected = { data: [], meta: {} };
    service.listRoles.mockReturnValue(expected);

    expect(controller.listRoles(query)).toBe(expected);
    expect(service.listRoles).toHaveBeenCalledWith(query);
  });

  it('registra quién otorga un rol a un usuario', () => {
    const dto = { roleId: 'role-1' };
    service.assignRoleToUser.mockReturnValue([]);

    void controller.assignUserRole('user-1', dto, {
      id: 'admin-1',
      roles: ['admin'],
      permissions: ['rbac:manage'],
    });

    expect(service.assignRoleToUser).toHaveBeenCalledWith(
      'user-1',
      dto,
      'admin-1',
    );
  });

  it('usa null como otorgante cuando no hay usuario en la petición', () => {
    service.assignRoleToUser.mockReturnValue([]);

    void controller.assignUserRole('user-1', { roleId: 'role-1' });

    expect(service.assignRoleToUser).toHaveBeenCalledWith(
      'user-1',
      { roleId: 'role-1' },
      null,
    );
  });

  it('delega la eliminación de permisos', () => {
    service.deletePermission.mockReturnValue({
      deleted: true,
      assignmentsRemoved: 1,
    });

    expect(controller.deletePermission('perm-1')).toEqual({
      deleted: true,
      assignmentsRemoved: 1,
    });
    expect(service.deletePermission).toHaveBeenCalledWith('perm-1');
  });

  it('delega la consulta de accesos efectivos', () => {
    service.getEffectiveAccess.mockReturnValue({
      roles: ['admin'],
      permissions: ['rbac:manage'],
    });

    expect(controller.getUserAccess('user-1')).toEqual({
      roles: ['admin'],
      permissions: ['rbac:manage'],
    });
    expect(service.getEffectiveAccess).toHaveBeenCalledWith('user-1');
  });
});
