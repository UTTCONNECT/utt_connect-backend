import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { DepartmentManager } from '../departments/entities/department-manager.entity';
import { RbacService } from '../rbac/rbac.service';
import { CreateUserDto } from './dto/create-user.dto';
import { QueryUsersDto } from './dto/query-users.dto';
import {
  UpdateUserStatusDto,
  USER_STATUSES,
} from './dto/update-user-status.dto';
import { UpdateUserDto } from './dto/update-user.dto';
import { User } from './entities/user.entity';

export interface UserWithAuthorization {
  user: User;
  roles: string[];
  permissions: string[];
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(DepartmentManager)
    private readonly departmentManagers: Repository<DepartmentManager>,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
  ) {}

  async findById(id: string): Promise<User> {
    const user = await this.users.findOneBy({ id } as any);
    if (!user) {
      throw new NotFoundException(`No existe el usuario ${id}`);
    }
    return user as any;
  }

  async findWithAuthorization(id: string): Promise<UserWithAuthorization> {
    const user = await this.findById(id);
    const { roles, permissions } = await this.rbac.getAuthorization((user as any).id);
    return { user, roles, permissions };
  }

  async create(dto: CreateUserDto, actorId: string): Promise<User> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.users.findOneBy({ email } as any);
    if (existing) {
      throw new ConflictException(`El usuario ${email} ya existe`);
    }

    const statusCode = dto.statusCode ?? 'pending';
    if (!USER_STATUSES.includes(statusCode as never)) {
      throw new BadRequestException(`Estado inválido. Valores permitidos: ${USER_STATUSES.join(', ')}`);
    }
    if (statusCode === 'active') {
      throw new BadRequestException('La cuenta se activa automáticamente cuando el usuario verifica su correo.');
    }

    const user: any = await this.users.save(
      this.users.create({
        email,
        displayName: dto.displayName ?? null,
        statusCode,
      } as any),
    );

    if (dto.roleCode) {
      const role: any = await this.rbac.findRoleByCode(dto.roleCode);
      if (!role) {
        throw new BadRequestException(`No existe el rol ${dto.roleCode}`);
      }
      await this.rbac.assignRoleToUser({ userId: user.id, roleId: role.id } as any, actorId);
    }

    if (dto.departmentId) {
      const roleCode = dto.roleCode ?? 'departamento';
      if (roleCode !== 'departamento') {
        throw new BadRequestException('Solo una cuenta con rol departamento puede tener departamento asignado.');
      }
      await this.departmentManagers.save(
        this.departmentManagers.create({
          departmentId: dto.departmentId,
          userId: user.id,
        } as any),
      );
    }

    await this.audit.record({
      eventTypeCode: 'user.created',
      actorUserId: actorId,
      subjectUserId: user.id,
      resourceType: 'user',
      resourceId: user.id,
      succeeded: true,
      payload: { email: user.email, statusCode: user.statusCode, roleCode: dto.roleCode ?? null, departmentId: dto.departmentId ?? null },
    } as any);

    return user;
  }

  async findAll(query: QueryUsersDto): Promise<PaginatedResult<User>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const qb = this.users.createQueryBuilder('user').where('user.deletedAt IS NULL');

    if (query.search) {
      qb.andWhere('(user.email ILIKE :search OR user.displayName ILIKE :search)', { search: `%${query.search}%` });
    }
    if (query.status) {
      qb.andWhere('user.statusCode = :status', { status: query.status });
    }

    const [data, total] = await qb.orderBy('user.createdAt', 'DESC').skip((page - 1) * limit).take(limit).getManyAndCount();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async updateProfile(userId: string, dto: UpdateUserDto): Promise<User> {
    const user: any = await this.findById(userId);
    if (dto.displayName !== undefined) {
      user.displayName = dto.displayName;
    }
    const saved = await this.users.save(user);
    await this.audit.record({
      eventTypeCode: 'user.updated',
      actorUserId: userId,
      subjectUserId: userId,
      resourceType: 'user',
      resourceId: userId,
      succeeded: true,
      payload: { fields: Object.keys(dto) },
    } as any);
    return saved as any;
  }

  async updateStatus(id: string, dto: UpdateUserStatusDto, actorId: string): Promise<User> {
    const user: any = await this.findById(id);
    if (id === actorId && dto.statusCode !== 'active') {
      throw new BadRequestException('No puedes suspender ni deshabilitar tu propia cuenta');
    }
    if (dto.statusCode === 'active' && !user.emailVerifiedAt) {
      throw new BadRequestException('No se puede activar una cuenta sin correo verificado');
    }
    user.statusCode = dto.statusCode;
    const saved = await this.users.save(user);
    await this.audit.record({
      eventTypeCode: 'user.status_updated',
      actorUserId: actorId,
      subjectUserId: user.id,
      resourceType: 'user',
      resourceId: user.id,
      succeeded: true,
      payload: { statusCode: dto.statusCode },
    } as any);
    return saved as any;
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) {
      throw new BadRequestException('No puedes eliminar tu propia cuenta');
    }
    await this.findById(id);
    await this.users.softDelete({ id } as any);
    await this.audit.record({
      eventTypeCode: 'user.deleted',
      actorUserId: actorId,
      subjectUserId: id,
      resourceType: 'user',
      resourceId: id,
      succeeded: true,
    } as any);
  }
}
