import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Between,
  FindOptionsWhere,
  LessThanOrEqual,
  MoreThanOrEqual,
  Repository,
} from 'typeorm';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { CreateAuditEventTypeDto } from './entities/dtos/create-audit-event-type.dto';
import { UpdateAuditEventTypeDto } from './entities/dtos/update-audit-event-type.dto';
import { AuditEventType } from './entities/audit-event-type.entity';
import { AuditEvent } from './entities/audit-event.entity';
import { QueryAuditEventsDto } from './dto/query-audit-events.dto';

export interface AuditInput {
  eventTypeCode: string;
  actorUserId?: string | null;
  subjectUserId?: string | null;
  magicLinkRequestId?: string | null;
  correlationId?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
  sourceIp?: string | null;
  userAgent?: string | null;
  succeeded: boolean;
  payload?: Record<string, unknown>;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditEvent)
    private readonly events: Repository<AuditEvent>,
    @InjectRepository(AuditEventType)
    private readonly eventTypes: Repository<AuditEventType>,
  ) {}

  /**
   * Registra un evento de auditoría. Nunca interrumpe el flujo principal:
   * si la escritura falla, solo se deja constancia en el log.
   */
  async record(input: AuditInput): Promise<void> {
    try {
      await this.events.insert({
        eventTypeCode: input.eventTypeCode,
        actorUserId: input.actorUserId ?? null,
        subjectUserId: input.subjectUserId ?? null,
        magicLinkRequestId: input.magicLinkRequestId ?? null,
        correlationId: input.correlationId ?? null,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
        sourceIp: input.sourceIp ?? null,
        userAgent: input.userAgent ?? null,
        succeeded: input.succeeded,
        payload: (input.payload ?? {}) as never,
      });
    } catch (error) {
      this.logger.error(
        `No se pudo registrar el evento ${input.eventTypeCode}`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }

  async findAll(
    query: QueryAuditEventsDto,
  ): Promise<PaginatedResult<AuditEvent>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const where: FindOptionsWhere<AuditEvent> = {};

    if (query.eventTypeCode) {
      where.eventTypeCode = query.eventTypeCode;
    }
    if (query.actorUserId) {
      where.actorUserId = query.actorUserId;
    }
    if (query.succeeded !== undefined) {
      where.succeeded = query.succeeded;
    }
    if (query.from && query.to) {
      where.occurredAt = Between(new Date(query.from), new Date(query.to));
    } else if (query.from) {
      where.occurredAt = MoreThanOrEqual(new Date(query.from));
    } else if (query.to) {
      where.occurredAt = LessThanOrEqual(new Date(query.to));
    }

    const [data, total] = await this.events.findAndCount({
      where,
      order: { occurredAt: 'DESC', id: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findTypes(
    page = 1,
    limit = 50,
  ): Promise<PaginatedResult<AuditEventType>> {
    const [data, total] = await this.eventTypes.findAndCount({
      order: { code: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async createType(dto: CreateAuditEventTypeDto): Promise<AuditEventType> {
    return this.eventTypes.save(this.eventTypes.create(dto));
  }

  async findType(code: string): Promise<AuditEventType | null> {
    return this.eventTypes.findOneBy({ code });
  }

  async updateType(
    code: string,
    dto: UpdateAuditEventTypeDto,
  ): Promise<AuditEventType | null> {
    await this.eventTypes.update({ code }, dto);
    return this.findType(code);
  }

  async removeType(code: string): Promise<void> {
    await this.eventTypes.delete({ code });
  }
}
