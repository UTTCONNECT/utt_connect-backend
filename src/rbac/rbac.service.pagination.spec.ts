import { DataSource } from 'typeorm';
import { QueryRbacDto } from './dto/query-rbac.dto';
import { Permission } from './entities/permission.entity';
import { Role } from './entities/role.entity';
import { RbacService } from './rbac.service';

function qbMock(): Record<string, jest.Mock> {
  const qb: Record<string, jest.Mock> = {};

  for (const method of ['where', 'orderBy', 'skip', 'take']) {
    qb[method] = jest.fn(() => qb);
  }

  qb.getManyAndCount = jest.fn();

  return qb;
}

const role: Role = {
  id: 'role-1',
  code: 'lector',
  name: 'Lector',
  description: 'Rol base',
  isSystem: true,
  createdAt: new Date(),
  updatedAt: new Date(),
};

const permission: Permission = {
  id: 'permission-1',
  code: 'chat.iniciar',
  description: 'Iniciar conversaciones',
  createdAt: new Date(),
};

const defaultQuery: QueryRbacDto = { page: 1, limit: 20 };

describe('RbacService (catálogos paginados)', () => {
  let service: RbacService;
  let roles: { createQueryBuilder: jest.Mock; findOneBy: jest.Mock };
  let permissions: { createQueryBuilder: jest.Mock };
  let dataSource: { query: jest.Mock; transaction: jest.Mock };

  beforeEach(() => {
    roles = {
      createQueryBuilder: jest.fn(),
      findOneBy: jest.fn(),
    };
    permissions = { createQueryBuilder: jest.fn() };
    dataSource = { query: jest.fn(), transaction: jest.fn() };

    service = new RbacService(
      dataSource as unknown as DataSource,
      roles as never,
      permissions as never,
      {} as never,
      {} as never,
      {} as never,
      { record: jest.fn() } as never,
    );
  });

  it('busca roles con filtro y paginación', async () => {
    const qb = qbMock();
    qb.getManyAndCount.mockResolvedValue([[role], 1]);
    roles.createQueryBuilder.mockReturnValue(qb);

    const result = await service.searchRoles({
      ...defaultQuery,
      page: 2,
      limit: 10,
      search: 'lector',
    });

    expect(qb.where).toHaveBeenCalledWith(expect.stringContaining('ILIKE'), {
      search: '%lector%',
    });
    expect(qb.skip).toHaveBeenCalledWith(10);
    expect(qb.take).toHaveBeenCalledWith(10);
    expect(result).toEqual({
      data: [role],
      total: 1,
      page: 2,
      limit: 10,
      totalPages: 1,
    });
  });

  it('busca permisos con filtro y paginación', async () => {
    const qb = qbMock();
    qb.getManyAndCount.mockResolvedValue([[permission], 21]);
    permissions.createQueryBuilder.mockReturnValue(qb);

    const result = await service.searchPermissions({
      ...defaultQuery,
      page: 2,
      limit: 20,
      search: 'chat',
    });

    expect(qb.where).toHaveBeenCalledWith(
      expect.stringContaining('permission.description'),
      { search: '%chat%' },
    );
    expect(qb.skip).toHaveBeenCalledWith(20);
    expect(result.totalPages).toBe(2);
  });

  it('lista los usuarios asignados a un rol', async () => {
    roles.findOneBy.mockResolvedValue(role);
    dataSource.query.mockResolvedValue([
      {
        userId: 'user-1',
        email: 'lector@utt.edu.mx',
        displayName: 'Lector',
        grantedAt: new Date(),
        expiresAt: null,
      },
    ]);

    const result = await service.listRoleUsers(role.id);

    expect(dataSource.query).toHaveBeenCalledWith(
      expect.stringContaining('WHERE ur.role_id = $1'),
      [role.id],
    );
    expect(result[0].email).toBe('lector@utt.edu.mx');
  });

  it('lanza NotFound si el rol no existe al listar sus usuarios', async () => {
    roles.findOneBy.mockResolvedValue(null);

    await expect(service.listRoleUsers('missing')).rejects.toThrow(
      'No existe el rol missing',
    );
  });
});
