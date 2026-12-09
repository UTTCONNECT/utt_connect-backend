import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { DepartmentsService } from '../departments/departments.service';
import { Department } from '../departments/entities/department.entity';
import { NotificationsService } from '../notifications/notifications.service';
import { RbacService } from '../rbac/rbac.service';
import { User } from '../users/entities/user.entity';
import { CreateAnnouncementDto } from './dto/create-announcement.dto';
import { QueryAnnouncementsDto } from './dto/query-announcements.dto';
import { UpdateAnnouncementDto } from './dto/update-announcement.dto';
import { Announcement } from './entities/announcement.entity';

export interface AnnouncementView {
  id: string;
  departmentId: string;
  departmentName: string | null;
  authorUserId: string;
  authorName: string | null;
  title: string;
  body: string;
  attachments: Record<string, unknown>[];
  publishedAt: Date;
  updatedAt: Date;
}

@Injectable()
export class AnnouncementsService {
  private readonly logger = new Logger(AnnouncementsService.name);

  constructor(
    @InjectRepository(Announcement)
    private readonly announcements: Repository<Announcement>,
    @InjectRepository(Department)
    private readonly departments: Repository<Department>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly departmentsService: DepartmentsService,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async create(
    dto: CreateAnnouncementDto,
    authorId: string,
  ): Promise<AnnouncementView> {
    await this.departmentsService.findOne(dto.departmentId);
    await this.assertCanPublish(dto.departmentId, authorId);

    const announcement = await this.announcements.save(
      this.announcements.create({
        departmentId: dto.departmentId,
        authorUserId: authorId,
        title: dto.title,
        body: dto.body,
        attachments: (dto.attachments ?? []) as unknown as Record<
          string,
          unknown
        >[],
      }),
    );

    await this.audit.record({
      eventTypeCode: 'announcement.created',
      actorUserId: authorId,
      resourceType: 'announcement',
      resourceId: announcement.id,
      succeeded: true,
      payload: { departmentId: dto.departmentId, title: dto.title },
    });

    // El push no bloquea la respuesta; cualquier fallo queda en el log.
    void this.notifications
      .broadcast(
        {
          title: 'Nuevo aviso',
          body: dto.title,
          type: 'announcement',
          data: {
            announcementId: announcement.id,
            departmentId: dto.departmentId,
          },
        },
        authorId,
      )
      .catch((error) =>
        this.logger.error(
          'No se pudo notificar el nuevo aviso',
          error instanceof Error ? error.stack : String(error),
        ),
      );

    return await this.findOne(announcement.id);
  }

  async findAll(
    query: QueryAnnouncementsDto,
  ): Promise<PaginatedResult<AnnouncementView>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const qb = this.announcements
      .createQueryBuilder('announcement')
      .where('announcement.deletedAt IS NULL');

    if (query.search) {
      qb.andWhere(
        '(announcement.title ILIKE :search OR announcement.body ILIKE :search)',
        { search: `%${query.search}%` },
      );
    }
    if (query.departmentId) {
      qb.andWhere('announcement.departmentId = :departmentId', {
        departmentId: query.departmentId,
      });
    }
    if (query.from) {
      qb.andWhere('announcement.publishedAt >= :from', {
        from: new Date(query.from),
      });
    }
    if (query.to) {
      qb.andWhere('announcement.publishedAt <= :to', {
        to: new Date(query.to),
      });
    }

    const [rows, total] = await qb
      .orderBy('announcement.publishedAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data: await this.enrich(rows),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string): Promise<AnnouncementView> {
    const announcement = await this.announcements.findOneBy({ id });
    if (!announcement) {
      throw new NotFoundException(`No existe el aviso ${id}`);
    }

    const [view] = await this.enrich([announcement]);
    return view;
  }

  async update(
    id: string,
    dto: UpdateAnnouncementDto,
    userId: string,
  ): Promise<AnnouncementView> {
    const announcement = await this.announcements.findOneBy({ id });
    if (!announcement) {
      throw new NotFoundException(`No existe el aviso ${id}`);
    }

    await this.assertCanModify(announcement, userId);

    if (dto.departmentId && dto.departmentId !== announcement.departmentId) {
      await this.departmentsService.findOne(dto.departmentId);
      await this.assertCanPublish(dto.departmentId, userId);
      announcement.departmentId = dto.departmentId;
    }

    if (dto.title !== undefined) {
      announcement.title = dto.title;
    }
    if (dto.body !== undefined) {
      announcement.body = dto.body;
    }
    if (dto.attachments !== undefined) {
      announcement.attachments = dto.attachments as unknown as Record<
        string,
        unknown
      >[];
    }

    await this.announcements.save(announcement);

    await this.audit.record({
      eventTypeCode: 'announcement.updated',
      actorUserId: userId,
      resourceType: 'announcement',
      resourceId: announcement.id,
      succeeded: true,
      payload: { fields: Object.keys(dto) },
    });

    return this.findOne(announcement.id);
  }

  async remove(id: string, userId: string): Promise<void> {
    const announcement = await this.announcements.findOneBy({ id });
    if (!announcement) {
      throw new NotFoundException(`No existe el aviso ${id}`);
    }

    await this.assertCanModify(announcement, userId);
    await this.announcements.softDelete({ id });

    await this.audit.record({
      eventTypeCode: 'announcement.deleted',
      actorUserId: userId,
      resourceType: 'announcement',
      resourceId: id,
      succeeded: true,
      payload: { title: announcement.title },
    });
  }

  private async assertCanPublish(
    departmentId: string,
    userId: string,
  ): Promise<void> {
    if (await this.rbac.hasPermission(userId, 'avisos.moderar')) {
      return;
    }

    if (!(await this.departmentsService.isManager(userId, departmentId))) {
      throw new ForbiddenException(
        'Solo el departamento responsable o un moderador puede publicar este aviso',
      );
    }
  }

  private async assertCanModify(
    announcement: Announcement,
    userId: string,
  ): Promise<void> {
    if (announcement.authorUserId === userId) {
      return;
    }

    if (await this.rbac.hasPermission(userId, 'avisos.moderar')) {
      return;
    }

    throw new ForbiddenException(
      'Solo el autor del aviso o un moderador puede modificarlo',
    );
  }

  private async enrich(rows: Announcement[]): Promise<AnnouncementView[]> {
    const departmentIds = [...new Set(rows.map((row) => row.departmentId))];
    const authorIds = [...new Set(rows.map((row) => row.authorUserId))];

    const [departments, authors] = await Promise.all([
      departmentIds.length
        ? this.departments.findBy({ id: In(departmentIds) })
        : Promise.resolve([]),
      authorIds.length
        ? this.users.findBy({ id: In(authorIds) })
        : Promise.resolve([]),
    ]);

    const departmentNames = new Map(
      departments.map((department) => [department.id, department.name]),
    );
    const authorNames = new Map(
      authors.map((author) => [author.id, author.displayName ?? author.email]),
    );

    return rows.map((row) => ({
      id: row.id,
      departmentId: row.departmentId,
      departmentName: departmentNames.get(row.departmentId) ?? null,
      authorUserId: row.authorUserId,
      authorName: authorNames.get(row.authorUserId) ?? null,
      title: row.title,
      body: row.body,
      attachments: row.attachments,
      publishedAt: row.publishedAt,
      updatedAt: row.updatedAt,
    }));
  }
}
