import { DataSource } from 'typeorm';
import {
  RBAC_PERMISSION_DEFINITIONS,
  RBAC_ROLE_DEFINITIONS,
} from './constants/rbac.constants';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { RbacSeedService, RbacSeedResult } from './rbac.seed.service';

interface RepoMock {
  findOne: jest.Mock;
  create: jest.Mock;
  save: jest.Mock;
  insert: jest.Mock;
}

function repoMock(): RepoMock {
  return {
    findOne: jest.fn(),
    create: jest.fn((input: unknown) => input),
    save: jest.fn((entity: unknown) => Promise.resolve(entity)),
    insert: jest.fn().mockResolvedValue(undefined),
  };
}

interface FindOptionsWithCode {
  where: { code: string };
}

interface DataSourceMock {
  transaction: jest.Mock;
}

function buildService(): {
  service: RbacSeedService;
  permissionsRepo: RepoMock;
  rolesRepo: RepoMock;
  rolePermissionsRepo: RepoMock;
} {
  const permissionsRepo = repoMock();
  const rolesRepo = repoMock();
  const rolePermissionsRepo = repoMock();

  const manager = {
    getRepository: jest.fn((entity: unknown) => {
      if (entity === Permission) return permissionsRepo;
      if (entity === Role) return rolesRepo;
      if (entity === RolePermission) return rolePermissionsRepo;
      throw new Error('Repositorio no esperado');
    }),
  };

  const dataSource: DataSourceMock = {
    transaction: jest.fn(
      (callback: (managerArg: typeof manager) => Promise<unknown>) =>
        callback(manager),
    ),
  };

  const service = new RbacSeedService(dataSource as unknown as DataSource);

  return { service, permissionsRepo, rolesRepo, rolePermissionsRepo };
}

describe('RbacSeedService', () => {
  it('crea permisos, roles y asignaciones cuando no existen', async () => {
    const { service, permissionsRepo, rolesRepo, rolePermissionsRepo } =
      buildService();

    permissionsRepo.findOne.mockResolvedValue(null);
    permissionsRepo.save.mockImplementation((entity) =>
      Promise.resolve({
        ...(entity as Permission),
        id: `p-${(entity as Permission).code}`,
      }),
    );
    rolesRepo.findOne.mockResolvedValue(null);
    rolesRepo.save.mockImplementation((entity) =>
      Promise.resolve({
        ...(entity as Role),
        id: `r-${(entity as Role).code}`,
      }),
    );
    rolePermissionsRepo.findOne.mockResolvedValue(null);

    const result: RbacSeedResult = await service.seed();
    const expectedAssignments = RBAC_ROLE_DEFINITIONS.reduce(
      (total, role) => total + role.permissions.length,
      0,
    );

    expect(result.permissionsCreated).toBe(RBAC_PERMISSION_DEFINITIONS.length);
    expect(result.rolesCreated).toBe(RBAC_ROLE_DEFINITIONS.length);
    expect(result.assignmentsCreated).toBe(expectedAssignments);
    expect(rolePermissionsRepo.insert).toHaveBeenCalledTimes(
      expectedAssignments,
    );
  });

  it('es idempotente y no duplica datos existentes', async () => {
    const { service, permissionsRepo, rolesRepo, rolePermissionsRepo } =
      buildService();

    permissionsRepo.findOne.mockImplementation(
      (options: FindOptionsWithCode) => {
        const definition = RBAC_PERMISSION_DEFINITIONS.find(
          (item) => item.code === options.where.code,
        );
        return Promise.resolve({
          id: `p-${definition?.code}`,
          code: definition?.code,
          description: definition?.description,
          createdAt: new Date(),
        });
      },
    );

    rolesRepo.findOne.mockImplementation((options: FindOptionsWithCode) => {
      const definition = RBAC_ROLE_DEFINITIONS.find(
        (item) => item.code === options.where.code,
      );
      return Promise.resolve({
        id: `r-${definition?.code}`,
        code: definition?.code,
        name: definition?.name,
        description: definition?.description,
        isSystem: true,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });

    rolePermissionsRepo.findOne.mockResolvedValue({
      roleId: 'r-admin',
      permissionId: 'p-posts:read',
      grantedAt: new Date(),
    });

    const result = await service.seed();

    expect(result).toEqual({
      permissionsCreated: 0,
      permissionsUpdated: 0,
      rolesCreated: 0,
      rolesUpdated: 0,
      assignmentsCreated: 0,
    });
    expect(rolePermissionsRepo.insert).not.toHaveBeenCalled();
  });

  it('actualiza descripciones desalineadas de permisos y roles', async () => {
    const { service, permissionsRepo, rolesRepo, rolePermissionsRepo } =
      buildService();

    permissionsRepo.findOne.mockImplementation((options: FindOptionsWithCode) =>
      Promise.resolve({
        id: `p-${options.where.code}`,
        code: options.where.code,
        description: 'descripción anterior',
        createdAt: new Date(),
      }),
    );

    rolesRepo.findOne.mockImplementation((options: FindOptionsWithCode) => {
      return Promise.resolve({
        id: `r-${options.where.code}`,
        code: options.where.code,
        name: 'nombre anterior',
        description: 'descripción anterior',
        isSystem: false,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    });

    rolePermissionsRepo.findOne.mockResolvedValue({
      roleId: 'r-any',
      permissionId: 'p-any',
      grantedAt: new Date(),
    });

    const result = await service.seed();

    expect(result.permissionsUpdated).toBe(RBAC_PERMISSION_DEFINITIONS.length);
    expect(result.rolesUpdated).toBe(RBAC_ROLE_DEFINITIONS.length);
  });

  it('ejecuta la siembra al arrancar la aplicación', async () => {
    const { service } = buildService();
    const seed = jest.spyOn(service, 'seed').mockResolvedValue({
      permissionsCreated: 0,
      permissionsUpdated: 0,
      rolesCreated: 0,
      rolesUpdated: 0,
      assignmentsCreated: 0,
    });

    await service.onApplicationBootstrap();

    expect(seed).toHaveBeenCalledTimes(1);
  });
});
