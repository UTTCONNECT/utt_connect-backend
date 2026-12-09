import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { User } from '../users/entities/user.entity';
import { RBAC_ROLES } from './constants/rbac.constants';
import { AssignRolePermissionsDto } from './entities/dtos/assign-role-permissions.dto';
import { AssignUserRoleDto } from './entities/dtos/assign-user-role.dto';
import { CreatePermissionDto } from './entities/dtos/create-permission.dto';
import { CreateRoleDto } from './entities/dtos/create-role.dto';
import { QueryRbacDto } from './entities/dtos/query-rbac.dto';
import { UpdatePermissionDto } from './entities/dtos/update-permission.dto';
import { UpdateRoleDto } from './entities/dtos/update-role.dto';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';

export interface RbacPaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface RbacPaginatedResponse<T> {
  data: T[];
  meta: RbacPaginationMeta;
}

export interface RoleWithPermissions extends Role {
  permissions: string[];
}

export interface UserRoleAssignment {
  roleId: string;
  roleCode: string;
  roleName: string;
  grantedAt: Date;
  grantedBy: string | null;
  expiresAt: Date | null;
  isExpired: boolean;
}

export interface RoleUserAssignment {
  userId: string;
  email: string;
  displayName: string | null;
  grantedAt: Date;
  expiresAt: Date | null;
  isExpired: boolean;
}

export interface EffectiveAccess {
  roles: string[];
  permissions: string[];
}

@Injectable()
export class RbacService {
  constructor(
    @InjectRepository(Role)
    private readonly rolesRepo: Repository<Role>,
    @InjectRepository(Permission)
    private readonly permissionsRepo: Repository<Permission>,
    @InjectRepository(RolePermission)
    private readonly rolePermissionsRepo: Repository<RolePermission>,
    @InjectRepository(UserRole)
    private readonly userRolesRepo: Repository<UserRole>,
    @InjectRepository(User)
    private readonly usersRepo: Repository<User>,
    private readonly dataSource: DataSource,
  ) {}

  // ---------------------------------------------------------------------------
  // Roles
  // ---------------------------------------------------------------------------

  async listRoles(
    query: QueryRbacDto,
  ): Promise<RbacPaginatedResponse<RoleWithPermissions>> {
    const qb = this.rolesRepo
      .createQueryBuilder('role')
      .orderBy('role.isSystem', 'DESC')
      .addOrderBy('role.name', 'ASC')
      .offset(query.skip)
      .limit(query.take);

    if (query.search) {
      qb.where('(role.code ILIKE :search OR role.name ILIKE :search)', {
        search: `%${query.search}%`,
      });
    }

    const [roles, total] = await qb.getManyAndCount();
    const permissionsByRole = await this.loadPermissionCodesByRoleIds(
      roles.map((role) => role.id),
    );

    return {
      data: roles.map((role) => ({
        ...role,
        permissions: permissionsByRole.get(role.id) ?? [],
      })),
      meta: this.buildMeta(total, query.page, query.limit),
    };
  }

  async getRole(id: string): Promise<RoleWithPermissions> {
    const role = await this.ensureRole(id);
    const permissions = await this.getRolePermissionCodes(id);

    return { ...role, permissions };
  }

  async createRole(dto: CreateRoleDto): Promise<RoleWithPermissions> {
    const existing = await this.rolesRepo.findOne({
      where: { code: dto.code },
    });

    if (existing) {
      throw new ConflictException(
        `Ya existe un rol con el código "${dto.code}"`,
      );
    }

    const role = this.rolesRepo.create({
      code: dto.code,
      name: dto.name,
      description: dto.description ?? null,
      isSystem: false,
    });

    const saved = await this.rolesRepo.save(role);
    return { ...saved, permissions: [] };
  }

  async updateRole(
    id: string,
    dto: UpdateRoleDto,
  ): Promise<RoleWithPermissions> {
    const role = await this.ensureRole(id);

    if (role.isSystem) {
      if (dto.code && dto.code !== role.code) {
        throw new ForbiddenException(
          'No se puede modificar el código de un rol del sistema',
        );
      }

      if (dto.isSystem !== undefined && dto.isSystem !== role.isSystem) {
        throw new ForbiddenException(
          'El campo isSystem de un rol del sistema es inmutable',
        );
      }
    }

    if (dto.code && dto.code !== role.code) {
      const duplicated = await this.rolesRepo.findOne({
        where: { code: dto.code },
      });

      if (duplicated) {
        throw new ConflictException(
          `Ya existe un rol con el código "${dto.code}"`,
        );
      }
    }

    if (dto.code !== undefined) role.code = dto.code;
    if (dto.name !== undefined) role.name = dto.name;
    if (dto.description !== undefined) {
      role.description = dto.description ?? null;
    }
    if (dto.isSystem !== undefined) role.isSystem = dto.isSystem;

    const saved = await this.rolesRepo.save(role);
    const permissions = await this.getRolePermissionCodes(saved.id);

    return { ...saved, permissions };
  }

  async deleteRole(id: string): Promise<{ deleted: true }> {
    const role = await this.ensureRole(id);

    if (role.isSystem) {
      throw new ForbiddenException('No se puede eliminar un rol del sistema');
    }

    const assignments = await this.userRolesRepo.count({
      where: { roleId: id },
    });

    if (assignments > 0) {
      throw new ConflictException(
        'No se puede eliminar un rol que tiene usuarios asignados',
      );
    }

    await this.dataSource.transaction(async (manager) => {
      await manager.delete(RolePermission, { roleId: id });
      await manager.delete(Role, { id });
    });

    return { deleted: true };
  }

  async getRoleUsers(
    roleId: string,
    query: QueryRbacDto,
  ): Promise<RbacPaginatedResponse<RoleUserAssignment>> {
    await this.ensureRole(roleId);

    const qb = this.userRolesRepo
      .createQueryBuilder('ur')
      .innerJoin(User, 'u', 'u.id = ur.user_id')
      .where('ur.role_id = :roleId', { roleId })
      .orderBy('u.display_name', 'ASC')
      .addOrderBy('u.email', 'ASC')
      .offset(query.skip)
      .limit(query.take);

    const total = await qb.getCount();
    const rows = await qb
      .select([
        'u.id AS "userId"',
        'u.email AS "email"',
        'u.display_name AS "displayName"',
        'ur.granted_at AS "grantedAt"',
        'ur.expires_at AS "expiresAt"',
      ])
      .getRawMany<{
        userId: string;
        email: string;
        displayName: string | null;
        grantedAt: Date;
        expiresAt: Date | null;
      }>();

    return {
      data: rows.map((row) => ({
        ...row,
        isExpired: this.isExpired(row.expiresAt),
      })),
      meta: this.buildMeta(total, query.page, query.limit),
    };
  }

  // ---------------------------------------------------------------------------
  // Permisos
  // ---------------------------------------------------------------------------

  async listPermissions(
    query: QueryRbacDto,
  ): Promise<RbacPaginatedResponse<Permission>> {
    const qb = this.permissionsRepo
      .createQueryBuilder('permission')
      .orderBy('permission.code', 'ASC')
      .offset(query.skip)
      .limit(query.take);

    if (query.search) {
      qb.where(
        '(permission.code ILIKE :search OR permission.description ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const [data, total] = await qb.getManyAndCount();

    return { data, meta: this.buildMeta(total, query.page, query.limit) };
  }

  async getPermission(id: string): Promise<Permission> {
    return this.ensurePermission(id);
  }

  async createPermission(dto: CreatePermissionDto): Promise<Permission> {
    const existing = await this.permissionsRepo.findOne({
      where: { code: dto.code },
    });

    if (existing) {
      throw new ConflictException(
        `Ya existe un permiso con el código "${dto.code}"`,
      );
    }

    const permission = this.permissionsRepo.create({
      code: dto.code,
      description: dto.description,
    });

    return this.permissionsRepo.save(permission);
  }

  async updatePermission(
    id: string,
    dto: UpdatePermissionDto,
  ): Promise<Permission> {
    const permission = await this.ensurePermission(id);

    if (dto.code && dto.code !== permission.code) {
      const duplicated = await this.permissionsRepo.findOne({
        where: { code: dto.code },
      });

      if (duplicated) {
        throw new ConflictException(
          `Ya existe un permiso con el código "${dto.code}"`,
        );
      }

      permission.code = dto.code;
    }

    if (dto.description !== undefined) {
      permission.description = dto.description;
    }

    return this.permissionsRepo.save(permission);
  }

  async deletePermission(
    id: string,
  ): Promise<{ deleted: true; assignmentsRemoved: number }> {
    await this.ensurePermission(id);

    return this.dataSource.transaction(async (manager) => {
      const assignments = await manager.delete(RolePermission, {
        permissionId: id,
      });
      await manager.delete(Permission, { id });

      return {
        deleted: true as const,
        assignmentsRemoved: assignments.affected ?? 0,
      };
    });
  }

  // ---------------------------------------------------------------------------
  // Permisos por rol
  // ---------------------------------------------------------------------------

  async getRolePermissions(roleId: string): Promise<Permission[]> {
    await this.ensureRole(roleId);

    return this.permissionsRepo
      .createQueryBuilder('permission')
      .innerJoin(RolePermission, 'rp', 'rp.permission_id = permission.id')
      .where('rp.role_id = :roleId', { roleId })
      .orderBy('permission.code', 'ASC')
      .getMany();
  }

  async assignPermissionsToRole(
    roleId: string,
    dto: AssignRolePermissionsDto,
  ): Promise<Permission[]> {
    await this.ensureRole(roleId);

    const permissions = await this.permissionsRepo.find({
      where: { id: In(dto.permissionIds) },
    });

    const foundIds = new Set(permissions.map((permission) => permission.id));
    const missing = dto.permissionIds.filter((id) => !foundIds.has(id));

    if (missing.length > 0) {
      throw new NotFoundException(
        `No se encontraron los permisos: ${missing.join(', ')}`,
      );
    }

    const existing = await this.rolePermissionsRepo.find({
      where: {
        roleId,
        permissionId: In(dto.permissionIds),
      },
    });

    const existingIds = new Set(
      existing.map((assignment) => assignment.permissionId),
    );

    const toInsert = permissions
      .filter((permission) => !existingIds.has(permission.id))
      .map((permission) =>
        this.rolePermissionsRepo.create({
          roleId,
          permissionId: permission.id,
        }),
      );

    if (toInsert.length > 0) {
      await this.rolePermissionsRepo.save(toInsert, { chunk: 100 });
    }

    return this.getRolePermissions(roleId);
  }

  async removePermissionFromRole(
    roleId: string,
    permissionId: string,
  ): Promise<{ removed: true }> {
    await this.ensureRole(roleId);
    await this.ensurePermission(permissionId);

    const result = await this.rolePermissionsRepo.delete({
      roleId,
      permissionId,
    });

    if (!result.affected) {
      throw new NotFoundException('El rol no tiene asignado ese permiso');
    }

    return { removed: true };
  }

  // ---------------------------------------------------------------------------
  // Roles por usuario
  // ---------------------------------------------------------------------------

  async getUserRoles(userId: string): Promise<UserRoleAssignment[]> {
    await this.ensureUser(userId);

    const rows = await this.userRolesRepo
      .createQueryBuilder('ur')
      .innerJoin(Role, 'role', 'role.id = ur.role_id')
      .where('ur.user_id = :userId', { userId })
      .select([
        'role.id AS "roleId"',
        'role.code AS "roleCode"',
        'role.name AS "roleName"',
        'ur.granted_at AS "grantedAt"',
        'ur.granted_by AS "grantedBy"',
        'ur.expires_at AS "expiresAt"',
      ])
      .orderBy('role.name', 'ASC')
      .getRawMany<{
        roleId: string;
        roleCode: string;
        roleName: string;
        grantedAt: Date;
        grantedBy: string | null;
        expiresAt: Date | null;
      }>();

    return rows.map((row) => ({
      ...row,
      isExpired: this.isExpired(row.expiresAt),
    }));
  }

  async assignRoleToUser(
    userId: string,
    dto: AssignUserRoleDto,
    grantedBy: string | null = null,
  ): Promise<UserRoleAssignment[]> {
    await this.ensureUser(userId);
    await this.ensureRole(dto.roleId);

    const expiresAt = dto.expiresAt ? new Date(dto.expiresAt) : null;
    const existing = await this.userRolesRepo.findOne({
      where: { userId, roleId: dto.roleId },
    });

    if (existing) {
      existing.expiresAt = expiresAt;
      existing.grantedBy = grantedBy;
      await this.userRolesRepo.save(existing);
    } else {
      const assignment = this.userRolesRepo.create({
        userId,
        roleId: dto.roleId,
        grantedBy,
        expiresAt,
      });
      await this.userRolesRepo.save(assignment);
    }

    return this.getUserRoles(userId);
  }

  async removeRoleFromUser(
    userId: string,
    roleId: string,
  ): Promise<{ removed: true }> {
    await this.ensureUser(userId);
    const role = await this.ensureRole(roleId);

    const assignment = await this.userRolesRepo.findOne({
      where: { userId, roleId },
    });

    if (!assignment) {
      throw new NotFoundException('El usuario no tiene asignado ese rol');
    }

    if (role.code === RBAC_ROLES.ADMIN) {
      const activeAdmins = await this.userRolesRepo
        .createQueryBuilder('ur')
        .innerJoin(Role, 'role', 'role.id = ur.role_id')
        .where('role.code = :code', { code: RBAC_ROLES.ADMIN })
        .andWhere('(ur.expires_at IS NULL OR ur.expires_at > now())')
        .getCount();

      if (activeAdmins <= 1) {
        throw new ConflictException(
          'No se puede quitar el último administrador activo',
        );
      }
    }

    await this.userRolesRepo.delete({ userId, roleId });
    return { removed: true };
  }

  async getEffectiveAccess(userId: string): Promise<EffectiveAccess> {
    await this.ensureUser(userId);

    const roleRows = await this.userRolesRepo
      .createQueryBuilder('ur')
      .innerJoin(Role, 'role', 'role.id = ur.role_id')
      .where('ur.user_id = :userId', { userId })
      .andWhere('(ur.expires_at IS NULL OR ur.expires_at > now())')
      .select('role.code', 'code')
      .distinct(true)
      .getRawMany<{ code: string }>();

    const permissionRows = await this.userRolesRepo
      .createQueryBuilder('ur')
      .innerJoin(RolePermission, 'rp', 'rp.role_id = ur.role_id')
      .innerJoin(Permission, 'permission', 'permission.id = rp.permission_id')
      .where('ur.user_id = :userId', { userId })
      .andWhere('(ur.expires_at IS NULL OR ur.expires_at > now())')
      .select('permission.code', 'code')
      .distinct(true)
      .getRawMany<{ code: string }>();

    return {
      roles: roleRows.map((row) => row.code).sort(),
      permissions: permissionRows.map((row) => row.code).sort(),
    };
  }

  /**
   * Construye el snapshot de roles y permisos que se incorpora al JWT
   * del usuario al iniciar sesión.
   */
  async getAccessSnapshot(userId: string): Promise<EffectiveAccess> {
    return this.getEffectiveAccess(userId);
  }

  // ---------------------------------------------------------------------------
  // Helpers internos
  // ---------------------------------------------------------------------------

  private async ensureRole(id: string): Promise<Role> {
    const role = await this.rolesRepo.findOne({ where: { id } });

    if (!role) {
      throw new NotFoundException(`No existe el rol con id ${id}`);
    }

    return role;
  }

  private async ensurePermission(id: string): Promise<Permission> {
    const permission = await this.permissionsRepo.findOne({ where: { id } });

    if (!permission) {
      throw new NotFoundException(`No existe el permiso con id ${id}`);
    }

    return permission;
  }

  private async ensureUser(id: string): Promise<User> {
    const user = await this.usersRepo.findOne({ where: { id } });

    if (!user) {
      throw new NotFoundException(`No existe el usuario con id ${id}`);
    }

    return user;
  }

  private async getRolePermissionCodes(roleId: string): Promise<string[]> {
    const rows = await this.rolePermissionsRepo
      .createQueryBuilder('rp')
      .innerJoin(Permission, 'permission', 'permission.id = rp.permission_id')
      .where('rp.role_id = :roleId', { roleId })
      .select('permission.code', 'code')
      .orderBy('permission.code', 'ASC')
      .getRawMany<{ code: string }>();

    return rows.map((row) => row.code);
  }

  private async loadPermissionCodesByRoleIds(
    roleIds: string[],
  ): Promise<Map<string, string[]>> {
    const result = new Map<string, string[]>();

    if (roleIds.length === 0) {
      return result;
    }

    const rows = await this.rolePermissionsRepo
      .createQueryBuilder('rp')
      .innerJoin(Permission, 'permission', 'permission.id = rp.permission_id')
      .where('rp.role_id IN (:...roleIds)', { roleIds })
      .select('rp.role_id', 'roleId')
      .addSelect('permission.code', 'code')
      .orderBy('permission.code', 'ASC')
      .getRawMany<{ roleId: string; code: string }>();

    for (const row of rows) {
      const list = result.get(row.roleId) ?? [];
      list.push(row.code);
      result.set(row.roleId, list);
    }

    return result;
  }

  private isExpired(expiresAt: Date | string | null): boolean {
    if (!expiresAt) {
      return false;
    }

    return new Date(expiresAt).getTime() <= Date.now();
  }

  private buildMeta(
    total: number,
    page: number,
    limit: number,
  ): RbacPaginationMeta {
    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return {
      total,
      page,
      limit,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1,
    };
  }
}
