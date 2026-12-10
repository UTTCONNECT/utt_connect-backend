import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { RbacService } from '../rbac/rbac.service';
import { User } from '../users/entities/user.entity';
import { AssignDepartmentManagerDto } from './dto/assign-department-manager.dto';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { QueryDepartmentsDto } from './dto/query-departments.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { DepartmentManager } from './entities/department-manager.entity';
import { Department } from './entities/department.entity';

export interface DepartmentManagerView {
  id: string;
  email: string;
  displayName: string | null;
}

@Injectable()
export class DepartmentsService {
  constructor(
    @InjectRepository(Department)
    private readonly departments: Repository<Department>,
    @InjectRepository(DepartmentManager)
    private readonly managers: Repository<DepartmentManager>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
  ) {}

  async create(
    dto: CreateDepartmentDto,
    actorId: string | null,
  ): Promise<Department> {
    const duplicated = await this.departments.findOneBy({ name: dto.name });
    if (duplicated) {
      throw new ConflictException(`El departamento ${dto.name} ya existe`);
    }

    const department = await this.departments.save(
      this.departments.create({
        name: dto.name,
        description: dto.description ?? '',
        logoUrl: dto.logoUrl ?? null,
        contactEmail: dto.contactEmail ?? null,
        isActive: dto.isActive ?? true,
      }),
    );

    await this.audit.record({
      eventTypeCode: 'department.created',
      actorUserId: actorId,
      resourceType: 'department',
      resourceId: department.id,
      succeeded: true,
      payload: { name: department.name },
    });

    return department;
  }

  async findMine(userId: string) {
    const ids = await this.getManagedDepartmentIds(userId);
    if (ids.length === 0) return [];
    return this.departments
      .createQueryBuilder('d')
      .where('d.id IN (:...ids)', { ids })
      .orderBy('d.name', 'ASC')
      .getMany();
  }

  async findAll(
    query: QueryDepartmentsDto,
  ): Promise<PaginatedResult<Department>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.departments
      .createQueryBuilder('department')
      .where('department.deletedAt IS NULL');

    if (!query.includeInactive) {
      qb.andWhere('department.isActive = true');
    }

    if (query.search) {
      qb.andWhere(
        '(department.name ILIKE :search OR department.description ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }

    const [data, total] = await qb
      .orderBy('department.name', 'ASC')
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

  async findOne(id: string): Promise<Department> {
    const department = await this.departments.findOneBy({ id });
    if (!department) {
      throw new NotFoundException(`No existe el departamento ${id}`);
    }
    return department;
  }

  async update(
    id: string,
    dto: UpdateDepartmentDto,
    actorId: string | null,
  ): Promise<Department> {
    const department = await this.findOne(id);

    if (dto.name && dto.name !== department.name) {
      const duplicated = await this.departments.findOneBy({
        name: dto.name,
      });
      if (duplicated) {
        throw new ConflictException(`El departamento ${dto.name} ya existe`);
      }
    }

    Object.assign(department, dto);
    const saved = await this.departments.save(department);

    await this.audit.record({
      eventTypeCode: 'department.updated',
      actorUserId: actorId,
      resourceType: 'department',
      resourceId: saved.id,
      succeeded: true,
      payload: { fields: Object.keys(dto) },
    });

    return saved;
  }

  async remove(id: string, actorId: string | null): Promise<void> {
    const department = await this.findOne(id);
    await this.departments.softDelete({ id });

    await this.audit.record({
      eventTypeCode: 'department.deleted',
      actorUserId: actorId,
      resourceType: 'department',
      resourceId: id,
      succeeded: true,
      payload: { name: department.name },
    });
  }

  async listManagers(departmentId: string): Promise<DepartmentManagerView[]> {
    await this.findOne(departmentId);

    return this.users.manager.query<DepartmentManagerView[]>(
      `SELECT u.id, u.email, u.display_name AS "displayName"
         FROM department_managers dm
         JOIN users u ON u.id = dm.user_id
        WHERE dm.department_id = $1
          AND u.deleted_at IS NULL
        ORDER BY u.display_name NULLS LAST, u.email`,
      [departmentId],
    );
  }

  async assignManager(
    departmentId: string,
    dto: AssignDepartmentManagerDto,
    actorId: string | null,
  ): Promise<DepartmentManagerView[]> {
    await this.findOne(departmentId);

    const user = await this.users.findOneBy({ id: dto.userId });
    if (!user) {
      throw new NotFoundException(`No existe el usuario ${dto.userId}`);
    }

    const current = await this.managers.findOneBy({ userId: dto.userId });
    if (current && current.departmentId !== departmentId) {
      throw new ConflictException(
        'El usuario ya es gestor de otro departamento',
      );
    }

    if (!current) {
      await this.managers.save(
        this.managers.create({
          departmentId,
          userId: dto.userId,
        }),
      );
    }

    const role = await this.rbac.findRoleByCode('departamento');
    if (role) {
      await this.rbac.assignRoleToUser(
        { userId: dto.userId, roleId: role.id },
        actorId,
      );
    }

    await this.audit.record({
      eventTypeCode: 'department.manager_assigned',
      actorUserId: actorId,
      subjectUserId: dto.userId,
      resourceType: 'department',
      resourceId: departmentId,
      succeeded: true,
    });

    return this.listManagers(departmentId);
  }

  async removeManager(
    departmentId: string,
    userId: string,
    actorId: string | null,
  ): Promise<void> {
    const result = await this.managers.delete({ departmentId, userId });
    if (!result.affected) {
      throw new NotFoundException(
        'El usuario no es gestor de este departamento',
      );
    }

    await this.audit.record({
      eventTypeCode: 'department.manager_removed',
      actorUserId: actorId,
      subjectUserId: userId,
      resourceType: 'department',
      resourceId: departmentId,
      succeeded: true,
    });
  }

  async isManager(userId: string, departmentId: string): Promise<boolean> {
    return (await this.managers.countBy({ userId, departmentId })) > 0;
  }

  async getManagedDepartmentIds(userId: string): Promise<string[]> {
    const rows = await this.managers.find({
      where: { userId },
      select: { departmentId: true },
    });
    return rows.map((row) => row.departmentId);
  }

  async getManagerIds(departmentId: string): Promise<string[]> {
    const rows = await this.managers.find({
      where: { departmentId },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }
}
