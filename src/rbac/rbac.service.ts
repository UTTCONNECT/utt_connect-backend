import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { User } from '../users/entities/user.entity';
import { QueryRbacDto } from './dto/query-rbac.dto';
import { CreatePermissionDto } from './entities/dtos/create-permission.dto';
import { CreateRoleDto } from './entities/dtos/create-role.dto';
import { CreateUserRoleDto } from './entities/dtos/create-user-role.dto';
import { UpdatePermissionDto } from './entities/dtos/update-permission.dto';
import { UpdateRoleDto } from './entities/dtos/update-role.dto';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';

interface CodeRow {
  code: string;
}

export interface UserAuthorization {
  roles: string[];
  permissions: string[];
}

export interface UserRoleDetail {
  id: string;
  code: string;
  name: string;
  grantedAt: Date;
  expiresAt: Date | null;
}

export interface RoleUserAssignment {
  userId: string;
  email: string;
  displayName: string | null;
  grantedAt: Date;
  expiresAt: Date | null;
}

@Injectable()
export class RbacService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Role)
    private readonly roles: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissions: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissions: Repository<RolePermission>,
    @InjectRepository(UserRole)
    private readonly userRoles: Repository<UserRole>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly audit: AuditService,
  ) {}

  async getRoles(userId: string): Promise<string[]> {
    const rows = await this.dataSource.query<CodeRow[]>(
      `SELECT r.code
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = $1
          AND (ur.expires_at IS NULL OR ur.expires_at > now())
        ORDER BY r.code`,
      [userId],
    );
    return rows.map((row) => row.code);
  }

  async getEffectivePermissions(userId: string): Promise<string[]> {
    const rows = await this.dataSource.query<CodeRow[]>(
      `SELECT DISTINCT p.code
         FROM user_roles ur
         JOIN role_permissions rp ON rp.role_id = ur.role_id
         JOIN permissions p ON p.id = rp.permission_id
        WHERE ur.user_id = $1
          AND (ur.expires_at IS NULL OR ur.expires_at > now())
        ORDER BY p.code`,
      [userId],
    );
    return rows.map((row) => row.code);
  }

  async getAuthorization(userId: string): Promise<UserAuthorization> {
    const [roles, permissions] = await Promise.all([
      this.getRoles(userId),
      this.getEffectivePermissions(userId),
    ]);
    return { roles, permissions };
  }

  async hasRole(userId: string, roleCode: string): Promise<boolean> {
    return (await this.getRoles(userId)).includes(roleCode);
  }

  async hasPermission(userId: string, permission: string): Promise<boolean> {
    return (await this.getEffectivePermissions(userId)).includes(permission);
  }

  listRoles(): Promise<Role[]> {
    return this.roles.find({ order: { code: 'ASC' } });
  }

  async searchRoles(query: QueryRbacDto): Promise<PaginatedResult<Role>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.roles.createQueryBuilder('role');

    if (query.search) {
      qb.where('(role.code ILIKE :search OR role.name ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    const [data, total] = await qb
      .orderBy('role.code', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  findRoleByCode(code: string): Promise<Role | null> {
    return this.roles.findOneBy({ code });
  }

  async findRole(id: string): Promise<Role> {
    const role = await this.roles.findOneBy({ id });
    if (!role) {
      throw new NotFoundException(`No existe el rol ${id}`);
    }
    return role;
  }

  async createRole(dto: CreateRoleDto, actorId: string | null): Promise<Role> {
    const existing = await this.roles.findOneBy({ code: dto.code });
    if (existing) {
      throw new ConflictException(`El rol ${dto.code} ya existe`);
    }

    const role = await this.roles.save(this.roles.create(dto));
    await this.audit.record({
      eventTypeCode: 'role.created',
      actorUserId: actorId,
      resourceType: 'role',
      resourceId: role.id,
      succeeded: true,
      payload: { code: role.code },
    });
    return role;
  }

  async updateRole(
    id: string,
    dto: UpdateRoleDto,
    actorId: string | null,
  ): Promise<Role> {
    const role = await this.findRole(id);

    if (
      role.isSystem &&
      ((dto.code && dto.code !== role.code) || dto.isSystem === false)
    ) {
      throw new ForbiddenException(
        'No se puede cambiar el código ni desmarcar un rol del sistema',
      );
    }

    if (dto.code && dto.code !== role.code) {
      const duplicated = await this.roles.findOneBy({ code: dto.code });
      if (duplicated) {
        throw new ConflictException(`El rol ${dto.code} ya existe`);
      }
    }

    Object.assign(role, dto);
    const saved = await this.roles.save(role);

    await this.audit.record({
      eventTypeCode: 'role.updated',
      actorUserId: actorId,
      resourceType: 'role',
      resourceId: saved.id,
      succeeded: true,
      payload: { code: saved.code },
    });
    return saved;
  }

  async deleteRole(id: string, actorId: string | null): Promise<void> {
    const role = await this.findRole(id);

    if (role.isSystem) {
      throw new ForbiddenException('No se puede eliminar un rol del sistema');
    }

    const assigned = await this.userRoles.countBy({ roleId: id });
    if (assigned > 0) {
      throw new ConflictException(
        'No se puede eliminar un rol que tiene usuarios asignados',
      );
    }

    await this.roles.delete({ id });
    await this.audit.record({
      eventTypeCode: 'role.deleted',
      actorUserId: actorId,
      resourceType: 'role',
      resourceId: id,
      succeeded: true,
      payload: { code: role.code },
    });
  }

  listPermissions(): Promise<Permission[]> {
    return this.permissions.find({ order: { code: 'ASC' } });
  }

  async searchPermissions(
    query: QueryRbacDto,
  ): Promise<PaginatedResult<Permission>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.permissions.createQueryBuilder('permission');

    if (query.search) {
      qb.where(
        '(permission.code ILIKE :search OR permission.description ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const [data, total] = await qb
      .orderBy('permission.code', 'ASC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  async findPermission(id: string): Promise<Permission> {
    const permission = await this.permissions.findOneBy({ id });
    if (!permission) {
      throw new NotFoundException(`No existe el permiso ${id}`);
    }
    return permission;
  }

  async createPermission(
    dto: CreatePermissionDto,
    actorId: string | null,
  ): Promise<Permission> {
    const existing = await this.permissions.findOneBy({ code: dto.code });
    if (existing) {
      throw new ConflictException(`El permiso ${dto.code} ya existe`);
    }

    const permission = await this.permissions.save(
      this.permissions.create(dto),
    );
    await this.audit.record({
      eventTypeCode: 'permission.created',
      actorUserId: actorId,
      resourceType: 'permission',
      resourceId: permission.id,
      succeeded: true,
      payload: { code: permission.code },
    });
    return permission;
  }

  async updatePermission(
    id: string,
    dto: UpdatePermissionDto,
    actorId: string | null,
  ): Promise<Permission> {
    const permission = await this.findPermission(id);

    if (dto.code && dto.code !== permission.code) {
      const duplicated = await this.permissions.findOneBy({ code: dto.code });
      if (duplicated) {
        throw new ConflictException(`El permiso ${dto.code} ya existe`);
      }
    }

    Object.assign(permission, dto);
    const saved = await this.permissions.save(permission);

    await this.audit.record({
      eventTypeCode: 'permission.updated',
      actorUserId: actorId,
      resourceType: 'permission',
      resourceId: saved.id,
      succeeded: true,
      payload: { code: saved.code },
    });
    return saved;
  }

  async deletePermission(id: string, actorId: string | null): Promise<void> {
    const permission = await this.findPermission(id);
    await this.permissions.delete({ id });
    await this.audit.record({
      eventTypeCode: 'permission.deleted',
      actorUserId: actorId,
      resourceType: 'permission',
      resourceId: id,
      succeeded: true,
      payload: { code: permission.code },
    });
  }

  async listRolePermissions(roleId: string): Promise<Permission[]> {
    await this.findRole(roleId);
    return this.permissions
      .createQueryBuilder('permission')
      .innerJoin(
        RolePermission,
        'rp',
        'rp.permission_id = permission.id AND rp.role_id = :roleId',
        { roleId },
      )
      .orderBy('permission.code', 'ASC')
      .getMany();
  }

  async listRoleUsers(roleId: string): Promise<RoleUserAssignment[]> {
    await this.findRole(roleId);

    return this.dataSource.query<RoleUserAssignment[]>(
      `SELECT u.id AS "userId", u.email, u.display_name AS "displayName",
              ur.granted_at AS "grantedAt", ur.expires_at AS "expiresAt"
         FROM user_roles ur
         JOIN users u ON u.id = ur.user_id
        WHERE ur.role_id = $1
        ORDER BY u.email`,
      [roleId],
    );
  }

  async setRolePermissions(
    roleId: string,
    permissionIds: string[],
    actorId: string | null,
  ): Promise<Permission[]> {
    await this.findRole(roleId);

    const uniqueIds = [...new Set(permissionIds)];
    if (uniqueIds.length > 0) {
      const found = await this.permissions.countBy({ id: In(uniqueIds) });
      if (found !== uniqueIds.length) {
        throw new BadRequestException(
          'Uno o más permisos indicados no existen',
        );
      }
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(RolePermission, { roleId });
      if (uniqueIds.length > 0) {
        await manager.insert(
          RolePermission,
          uniqueIds.map((permissionId) => ({ roleId, permissionId })),
        );
      }
    });

    await this.audit.record({
      eventTypeCode: 'role.updated',
      actorUserId: actorId,
      resourceType: 'role',
      resourceId: roleId,
      succeeded: true,
      payload: { permissionIds: uniqueIds },
    });

    return this.listRolePermissions(roleId);
  }

  async listUserRoles(userId: string): Promise<UserRoleDetail[]> {
    return this.dataSource.query<UserRoleDetail[]>(
      `SELECT r.id, r.code, r.name, ur.granted_at AS "grantedAt",
              ur.expires_at AS "expiresAt"
         FROM user_roles ur
         JOIN roles r ON r.id = ur.role_id
        WHERE ur.user_id = $1
        ORDER BY r.code`,
      [userId],
    );
  }

  async assignRoleToUser(
    dto: CreateUserRoleDto,
    actorId: string | null,
  ): Promise<UserRoleDetail[]> {
    const [user, role] = await Promise.all([
      this.users.findOneBy({ id: dto.userId }),
      this.roles.findOneBy({ id: dto.roleId }),
    ]);

    if (!user) {
      throw new NotFoundException(`No existe el usuario ${dto.userId}`);
    }
    if (!role) {
      throw new NotFoundException(`No existe el rol ${dto.roleId}`);
    }

    let expiresAt: Date | null = null;
    if (dto.expiresAt) {
      expiresAt = new Date(dto.expiresAt);
      if (expiresAt.getTime() <= Date.now()) {
        throw new BadRequestException('expiresAt debe ser una fecha futura');
      }
    }

    await this.dataSource.query(
      `INSERT INTO user_roles (user_id, role_id, granted_by, expires_at)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id, role_id)
       DO UPDATE SET granted_by = EXCLUDED.granted_by,
                     granted_at = now(),
                     expires_at = EXCLUDED.expires_at`,
      [dto.userId, dto.roleId, actorId, expiresAt],
    );

    await this.audit.record({
      eventTypeCode: 'role.granted',
      actorUserId: actorId,
      subjectUserId: dto.userId,
      resourceType: 'role',
      resourceId: dto.roleId,
      succeeded: true,
      payload: { roleCode: role.code, expiresAt },
    });

    return this.listUserRoles(dto.userId);
  }

  async revokeRoleFromUser(
    userId: string,
    roleId: string,
    actorId: string | null,
  ): Promise<void> {
    const result = await this.userRoles.delete({ userId, roleId });
    if (!result.affected) {
      throw new NotFoundException('El usuario no tiene ese rol asignado');
    }

    await this.audit.record({
      eventTypeCode: 'role.revoked',
      actorUserId: actorId,
      subjectUserId: userId,
      resourceType: 'role',
      resourceId: roleId,
      succeeded: true,
    });
  }

  /**
   * Asigna el rol lector a un usuario que todavía no tiene roles (RF-05).
   */
  async ensureDefaultRole(userId: string): Promise<string[]> {
    const current = await this.getRoles(userId);
    if (current.length > 0) {
      return current;
    }

    const role = await this.roles.findOneBy({ code: 'lector' });
    if (!role) {
      return current;
    }

    await this.dataSource.query(
      `INSERT INTO user_roles (user_id, role_id, granted_by, expires_at)
       VALUES ($1, $2, NULL, NULL)
       ON CONFLICT (user_id, role_id)
       DO UPDATE SET granted_at = now(), expires_at = NULL`,
      [userId, role.id],
    );

    await this.audit.record({
      eventTypeCode: 'role.granted',
      actorUserId: null,
      subjectUserId: userId,
      resourceType: 'role',
      resourceId: role.id,
      succeeded: true,
      payload: { reason: 'default_role', roleCode: role.code },
    });

    return this.getRoles(userId);
  }
}
