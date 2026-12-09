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
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
  ) {}

  async findById(id: string): Promise<User> {
    const user = await this.users.findOneBy({ id });
    if (!user) {
      throw new NotFoundException(`No existe el usuario ${id}`);
    }
    return user;
  }

  async findWithAuthorization(id: string): Promise<UserWithAuthorization> {
    const user = await this.findById(id);
    const { roles, permissions } = await this.rbac.getAuthorization(user.id);
    return { user, roles, permissions };
  }

  async create(dto: CreateUserDto, actorId: string): Promise<User> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.users.findOneBy({ email });
    if (existing) {
      throw new ConflictException(`El usuario ${email} ya existe`);
    }

    const statusCode = dto.statusCode ?? 'pending';
    if (!USER_STATUSES.includes(statusCode as never)) {
      throw new BadRequestException(
        `Estado inválido. Valores permitidos: ${USER_STATUSES.join(', ')}`,
      );
    }

    if (statusCode === 'active') {
      throw new BadRequestException(
        'La cuenta se activa automáticamente cuando el usuario verifica su correo.',
      );
    }

    const user = await this.users.save(
      this.users.create({
        email,
        displayName: dto.displayName ?? null,
        statusCode,
      }),
    );

    await this.audit.record({
      eventTypeCode: 'user.created',
      actorUserId: actorId,
      subjectUserId: user.id,
      resourceType: 'user',
      resourceId: user.id,
      succeeded: true,
      payload: { email: user.email, statusCode: user.statusCode },
    });

    return user;
  }

  async findAll(query: QueryUsersDto): Promise<PaginatedResult<User>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.users
      .createQueryBuilder('user')
      .where('user.deletedAt IS NULL');

    if (query.search) {
      qb.andWhere(
        '(user.email ILIKE :search OR user.displayName ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    if (query.status) {
      qb.andWhere('user.statusCode = :status', { status: query.status });
    }

    const [data, total] = await qb
      .orderBy('user.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async updateProfile(userId: string, dto: UpdateUserDto): Promise<User> {
    const user = await this.findById(userId);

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
    });

    return saved;
  }

  async updateStatus(
    id: string,
    dto: UpdateUserStatusDto,
    actorId: string,
  ): Promise<User> {
    const user = await this.findById(id);

    if (id === actorId && dto.statusCode !== 'active') {
      throw new BadRequestException(
        'No puedes suspender ni deshabilitar tu propia cuenta',
      );
    }

    if (dto.statusCode === 'active' && !user.emailVerifiedAt) {
      throw new BadRequestException(
        'No se puede activar una cuenta sin correo verificado',
      );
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
    });

    return saved;
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) {
      throw new BadRequestException('No puedes eliminar tu propia cuenta');
    }

    await this.findById(id);
    await this.users.softDelete({ id });

    await this.audit.record({
      eventTypeCode: 'user.deleted',
      actorUserId: actorId,
      subjectUserId: id,
      resourceType: 'user',
      resourceId: id,
      succeeded: true,
    });
  }
}
