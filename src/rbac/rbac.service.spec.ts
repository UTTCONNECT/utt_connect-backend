import {
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { DataSource, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { QueryRbacDto } from './entities/dtos/query-rbac.dto';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { RbacService } from './rbac.service';

type RepoMock<T> = jest.Mocked<
  Pick<
    Repository<T>,
    | 'findOne'
    | 'find'
    | 'save'
    | 'create'
    | 'insert'
    | 'delete'
    | 'count'
    | 'createQueryBuilder'
  >
>;

function repoMock<T>(): RepoMock<T> & Repository<T> {
  return {
    findOne: jest.fn(),
    find: jest.fn(),
    save: jest.fn((entity: unknown) => Promise.resolve(entity)),
    create: jest.fn((input: unknown) => input),
    insert: jest.fn(),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
    count: jest.fn().mockResolvedValue(0),
    createQueryBuilder: jest.fn(),
  } as unknown as RepoMock<T> & Repository<T>;
}

function qbMock(): Record<string, jest.Mock> {
  const qb: Record<string, jest.Mock> = {};

  for (const method of [
    'orderBy',
    'addOrderBy',
    'offset',
    'limit',
    'where',
    'andWhere',
    'innerJoin',
    'select',
    'addSelect',
    'distinct',
  ]) {
    qb[method] = jest.fn(() => qb);
  }

  for (const method of [
    'getManyAndCount',
    'getRawMany',
    'getCount',
    'getMany',
  ]) {
    qb[method] = jest.fn();
  }

  return qb;
}

interface DataSourceMock {
  transaction: jest.Mock;
  manager: {
    getRepository: jest.Mock;
    delete: jest.Mock;
  };
}

function dataSourceMock(): DataSourceMock {
  const manager = {
    getRepository: jest.fn(),
    delete: jest.fn().mockResolvedValue({ affected: 1 }),
  };

  return {
    manager,
    transaction: jest.fn(
      (callback: (managerArg: typeof manager) => Promise<unknown>) =>
        callback(manager),
    ),
  };
}

const baseRole: Role = {
  id: 'role-1',
  code: 'reader',
  name: 'Lector',
  description: 'Rol de prueba',
  isSystem: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const customRole: Role = {
  ...baseRole,
  id: 'role-2',
  code: 'custom',
  name: 'Personalizado',
  isSystem: false,
};

const basePermission: Permission = {
  id: 'perm-1',
  code: 'posts:read',
  description: 'Leer publicaciones',
  createdAt: new Date(),
};

const baseUser: User = {
  id: 'user-1',
  email: 'lector@utt.edu.mx',
  displayName: 'Lector',
  passwordHash: null,
  departmentId: null,
  avatarUrl: null,
  statusCode: 'active',
  emailVerifiedAt: new Date(),
  lastLoginAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  deletedAt: null,
};

const defaultQuery: QueryRbacDto = {
  page: 1,
  limit: 20,
  skip: 0,
  take: 20,
};

describe('RbacService', () => {
  let service: RbacService;
  let rolesRepo: RepoMock<Role>;
  let permissionsRepo: RepoMock<Permission>;
  let rolePermissionsRepo: RepoMock<RolePermission>;
  let userRolesRepo: RepoMock<UserRole>;
  let usersRepo: RepoMock<User>;
  let dataSource: DataSourceMock;

  beforeEach(() => {
    rolesRepo = repoMock<Role>();
    permissionsRepo = repoMock<Permission>();
    rolePermissionsRepo = repoMock<RolePermission>();
    userRolesRepo = repoMock<UserRole>();
    usersRepo = repoMock<User>();
    dataSource = dataSourceMock();

    service = new RbacService(
      rolesRepo,
      permissionsRepo,
      rolePermissionsRepo,
      userRolesRepo,
      usersRepo,
      dataSource as unknown as DataSource,
    );
  });

  describe('listRoles', () => {
    it('devuelve los roles paginados con sus permisos', async () => {
      const qb = qbMock();
      qb.getManyAndCount.mockResolvedValue([[baseRole], 1]);

      const permissionsQb = qbMock();
      permissionsQb.getRawMany.mockResolvedValue([
        { roleId: baseRole.id, code: 'posts:read' },
      ]);

      rolesRepo.createQueryBuilder.mockReturnValue(qb);
      rolePermissionsRepo.createQueryBuilder.mockReturnValue(permissionsQb);

      const result = await service.listRoles(defaultQuery);

      expect(result.data).toHaveLength(1);
      expect(result.data[0].permissions).toEqual(['posts:read']);
      expect(result.meta.total).toBe(1);
      expect(result.meta.hasNextPage).toBe(false);
    });

    it('aplica el filtro de búsqueda cuando se recibe', async () => {
      const qb = qbMock();
      qb.getManyAndCount.mockResolvedValue([[], 0]);
      rolesRepo.createQueryBuilder.mockReturnValue(qb);

      await service.listRoles({ ...defaultQuery, search: 'admin' });

      expect(qb.where).toHaveBeenCalledWith(expect.stringContaining('ILIKE'), {
        search: '%admin%',
      });
    });
  });

  describe('getRole', () => {
    it('devuelve el rol con sus permisos', async () => {
      rolesRepo.findOne.mockResolvedValue(baseRole);
      const qb = qbMock();
      qb.getRawMany.mockResolvedValue([{ code: 'posts:read' }]);
      rolePermissionsRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getRole(baseRole.id);

      expect(result.code).toBe('reader');
      expect(result.permissions).toEqual(['posts:read']);
    });

    it('lanza NotFound si el rol no existe', async () => {
      rolesRepo.findOne.mockResolvedValue(null);

      await expect(service.getRole('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('createRole', () => {
    it('rechaza códigos duplicados', async () => {
      rolesRepo.findOne.mockResolvedValue(baseRole);

      await expect(
        service.createRole({ code: 'reader', name: 'Lector' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('crea el rol con isSystem en false', async () => {
      rolesRepo.findOne.mockResolvedValue(null);
      rolesRepo.save.mockImplementation((entity) =>
        Promise.resolve({ ...(entity as Role), id: 'role-new' }),
      );

      const result = await service.createRole({
        code: 'nuevo',
        name: 'Nuevo rol',
        description: 'Descripción',
      });

      expect(rolesRepo.create).toHaveBeenCalledWith({
        code: 'nuevo',
        name: 'Nuevo rol',
        description: 'Descripción',
        isSystem: false,
      });
      expect(result.id).toBe('role-new');
      expect(result.permissions).toEqual([]);
    });
  });

  describe('updateRole', () => {
    it('impide cambiar el código de un rol del sistema', async () => {
      rolesRepo.findOne.mockResolvedValue(baseRole);

      await expect(
        service.updateRole(baseRole.id, { code: 'otro' }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('actualiza un rol personalizado', async () => {
      rolesRepo.findOne.mockResolvedValue({ ...customRole });
      rolesRepo.save.mockImplementation((entity) =>
        Promise.resolve(entity as Role),
      );
      const qb = qbMock();
      qb.getRawMany.mockResolvedValue([]);
      rolePermissionsRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.updateRole(customRole.id, {
        name: 'Actualizado',
      });

      expect(result.name).toBe('Actualizado');
    });

    it('rechaza cambiar el código a uno existente', async () => {
      rolesRepo.findOne
        .mockResolvedValueOnce({ ...customRole })
        .mockResolvedValueOnce(baseRole);

      await expect(
        service.updateRole(customRole.id, { code: 'reader' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('deleteRole', () => {
    it('impide eliminar roles del sistema', async () => {
      rolesRepo.findOne.mockResolvedValue(baseRole);

      await expect(service.deleteRole(baseRole.id)).rejects.toBeInstanceOf(
        ForbiddenException,
      );
    });

    it('impide eliminar roles con usuarios asignados', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      userRolesRepo.count.mockResolvedValue(2);

      await expect(service.deleteRole(customRole.id)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('elimina el rol y sus permisos en una transacción', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      userRolesRepo.count.mockResolvedValue(0);

      const result = await service.deleteRole(customRole.id);

      expect(result).toEqual({ deleted: true });
      expect(dataSource.manager.delete).toHaveBeenCalledWith(RolePermission, {
        roleId: customRole.id,
      });
      expect(dataSource.manager.delete).toHaveBeenCalledWith(Role, {
        id: customRole.id,
      });
    });
  });

  describe('getRoleUsers', () => {
    it('devuelve los usuarios asignados al rol', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      const qb = qbMock();
      qb.getCount.mockResolvedValue(1);
      qb.getRawMany.mockResolvedValue([
        {
          userId: baseUser.id,
          email: baseUser.email,
          displayName: baseUser.displayName,
          grantedAt: new Date(),
          expiresAt: null,
        },
      ]);
      userRolesRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getRoleUsers(customRole.id, defaultQuery);

      expect(result.data[0].email).toBe(baseUser.email);
      expect(result.data[0].isExpired).toBe(false);
    });
  });

  describe('permisos', () => {
    it('lista permisos paginados', async () => {
      const qb = qbMock();
      qb.getManyAndCount.mockResolvedValue([[basePermission], 1]);
      permissionsRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.listPermissions(defaultQuery);

      expect(result.data).toHaveLength(1);
      expect(result.meta.totalPages).toBe(1);
    });

    it('rechaza permisos duplicados', async () => {
      permissionsRepo.findOne.mockResolvedValue(basePermission);

      await expect(
        service.createPermission({
          code: 'posts:read',
          description: 'Duplicado',
        }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('elimina el permiso y sus asignaciones', async () => {
      permissionsRepo.findOne.mockResolvedValue(basePermission);

      const result = await service.deletePermission(basePermission.id);

      expect(result.deleted).toBe(true);
      expect(result.assignmentsRemoved).toBe(1);
    });
  });

  describe('assignPermissionsToRole', () => {
    it('asigna los permisos faltantes al rol', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      const second: Permission = {
        ...basePermission,
        id: 'perm-2',
        code: 'chat:start',
      };
      permissionsRepo.find.mockResolvedValue([basePermission, second]);
      rolePermissionsRepo.find.mockResolvedValue([]);
      rolePermissionsRepo.save.mockResolvedValue([]);

      const qb = qbMock();
      qb.getMany.mockResolvedValue([basePermission, second]);
      permissionsRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.assignPermissionsToRole(customRole.id, {
        permissionIds: [basePermission.id, second.id],
      });

      expect(rolePermissionsRepo.save).toHaveBeenCalledWith(
        [
          { roleId: customRole.id, permissionId: basePermission.id },
          { roleId: customRole.id, permissionId: second.id },
        ],
        { chunk: 100 },
      );
      expect(result).toHaveLength(2);
    });

    it('rechaza permisos que no existen', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      permissionsRepo.find.mockResolvedValue([basePermission]);

      await expect(
        service.assignPermissionsToRole(customRole.id, {
          permissionIds: [basePermission.id, 'missing'],
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('no duplica asignaciones existentes', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      permissionsRepo.find.mockResolvedValue([basePermission]);
      rolePermissionsRepo.find.mockResolvedValue([
        {
          roleId: customRole.id,
          permissionId: basePermission.id,
          grantedAt: new Date(),
        },
      ]);
      const qb = qbMock();
      qb.getMany.mockResolvedValue([basePermission]);
      permissionsRepo.createQueryBuilder.mockReturnValue(qb);

      await service.assignPermissionsToRole(customRole.id, {
        permissionIds: [basePermission.id],
      });

      expect(rolePermissionsRepo.save).not.toHaveBeenCalled();
    });
  });

  describe('removePermissionFromRole', () => {
    it('elimina la asignación existente', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      permissionsRepo.findOne.mockResolvedValue(basePermission);

      const result = await service.removePermissionFromRole(
        customRole.id,
        basePermission.id,
      );

      expect(result).toEqual({ removed: true });
    });

    it('lanza NotFound si la asignación no existe', async () => {
      rolesRepo.findOne.mockResolvedValue(customRole);
      permissionsRepo.findOne.mockResolvedValue(basePermission);
      rolePermissionsRepo.delete.mockResolvedValue({ affected: 0 });

      await expect(
        service.removePermissionFromRole(customRole.id, basePermission.id),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('roles por usuario', () => {
    it('devuelve los roles asignados al usuario', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      const qb = qbMock();
      qb.getRawMany.mockResolvedValue([
        {
          roleId: baseRole.id,
          roleCode: baseRole.code,
          roleName: baseRole.name,
          grantedAt: new Date(),
          grantedBy: null,
          expiresAt: null,
        },
      ]);
      userRolesRepo.createQueryBuilder.mockReturnValue(qb);

      const result = await service.getUserRoles(baseUser.id);

      expect(result[0].roleCode).toBe('reader');
      expect(result[0].isExpired).toBe(false);
    });

    it('asigna un rol nuevo al usuario', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      rolesRepo.findOne.mockResolvedValue(customRole);
      userRolesRepo.findOne.mockResolvedValue(null);
      userRolesRepo.save.mockResolvedValue({} as UserRole);
      const qb = qbMock();
      qb.getRawMany.mockResolvedValue([]);
      userRolesRepo.createQueryBuilder.mockReturnValue(qb);

      await service.assignRoleToUser(baseUser.id, {
        roleId: customRole.id,
      });

      expect(userRolesRepo.create).toHaveBeenCalledWith({
        userId: baseUser.id,
        roleId: customRole.id,
        grantedBy: null,
        expiresAt: null,
      });
      expect(userRolesRepo.save).toHaveBeenCalled();
    });

    it('actualiza la expiración si la asignación ya existe', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      rolesRepo.findOne.mockResolvedValue(customRole);
      const assignment: UserRole = {
        userId: baseUser.id,
        roleId: customRole.id,
        grantedBy: null,
        grantedAt: new Date(),
        expiresAt: null,
      };
      userRolesRepo.findOne.mockResolvedValue(assignment);
      userRolesRepo.save.mockResolvedValue(assignment);
      const qb = qbMock();
      qb.getRawMany.mockResolvedValue([]);
      userRolesRepo.createQueryBuilder.mockReturnValue(qb);

      await service.assignRoleToUser(baseUser.id, {
        roleId: customRole.id,
        expiresAt: '2030-01-01T00:00:00.000Z',
      });

      expect(assignment.expiresAt).toEqual(
        new Date('2030-01-01T00:00:00.000Z'),
      );
      expect(userRolesRepo.save).toHaveBeenCalledWith(assignment);
    });

    it('impide quitar el último administrador activo', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      rolesRepo.findOne.mockResolvedValue({
        ...baseRole,
        code: 'admin',
        name: 'Administrador',
      });
      userRolesRepo.findOne.mockResolvedValue({
        userId: baseUser.id,
        roleId: baseRole.id,
        grantedBy: null,
        grantedAt: new Date(),
        expiresAt: null,
      });
      const qb = qbMock();
      qb.getCount.mockResolvedValue(1);
      userRolesRepo.createQueryBuilder.mockReturnValue(qb);

      await expect(
        service.removeRoleFromUser(baseUser.id, baseRole.id),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('quita un rol que no es de administrador', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      rolesRepo.findOne.mockResolvedValue(customRole);
      userRolesRepo.findOne.mockResolvedValue({
        userId: baseUser.id,
        roleId: customRole.id,
        grantedBy: null,
        grantedAt: new Date(),
        expiresAt: null,
      });

      const result = await service.removeRoleFromUser(
        baseUser.id,
        customRole.id,
      );

      expect(result).toEqual({ removed: true });
      expect(userRolesRepo.delete).toHaveBeenCalledWith({
        userId: baseUser.id,
        roleId: customRole.id,
      });
    });

    it('lanza NotFound si el usuario no tiene el rol', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      rolesRepo.findOne.mockResolvedValue(customRole);
      userRolesRepo.findOne.mockResolvedValue(null);

      await expect(
        service.removeRoleFromUser(baseUser.id, customRole.id),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getEffectiveAccess', () => {
    it('devuelve roles y permisos vigentes sin duplicados', async () => {
      usersRepo.findOne.mockResolvedValue(baseUser);
      const rolesQb = qbMock();
      rolesQb.getRawMany.mockResolvedValue([
        { code: 'admin' },
        { code: 'reader' },
      ]);
      const permissionsQb = qbMock();
      permissionsQb.getRawMany.mockResolvedValue([
        { code: 'rbac:manage' },
        { code: 'posts:read' },
      ]);
      userRolesRepo.createQueryBuilder
        .mockReturnValueOnce(rolesQb)
        .mockReturnValueOnce(permissionsQb);

      const result = await service.getEffectiveAccess(baseUser.id);

      expect(result.roles).toEqual(['admin', 'reader']);
      expect(result.permissions).toEqual(['posts:read', 'rbac:manage']);
    });

    it('lanza NotFound si el usuario no existe', async () => {
      usersRepo.findOne.mockResolvedValue(null);

      await expect(
        service.getEffectiveAccess('missing'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
