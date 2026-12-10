import {
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { DepartmentsService } from '../departments/departments.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RbacService } from '../rbac/rbac.service';
import { QueryMessagesDto } from './dto/query-messages.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { StartConversationDto } from './dto/start-conversation.dto';
import { ConversationMember } from './entities/conversation-member.entity';
import { Conversation } from './entities/conversation.entity';
import { Message } from './entities/message.entity';

export interface ConversationView {
  id: string;
  type: string;
  departmentId: string | null;
  departmentName: string | null;
  title: string | null;
  createdBy: string;
  createdByName: string | null;
  createdByEmail: string | null;
  assignedTo: string | null;
  assignedToName: string | null;
  assignedToEmail: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastMessage: string | null;
  lastMessageAt: Date | null;
  unread: number;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    @InjectRepository(Conversation)
    private readonly conversations: Repository<Conversation>,
    @InjectRepository(ConversationMember)
    private readonly members: Repository<ConversationMember>,
    @InjectRepository(Message)
    private readonly messages: Repository<Message>,
    private readonly departmentsService: DepartmentsService,
    private readonly notifications: NotificationsService,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
  ) {}

  async startConversation(
    userId: string,
    dto: StartConversationDto,
  ): Promise<ConversationView> {
    const department = await this.departmentsService.findOne(dto.departmentId);
    const isManager = await this.departmentsService.isManager(
      userId,
      dto.departmentId,
    );
    const canStart = await this.rbac.hasPermission(userId, 'chat.iniciar');

    if (!canStart && !isManager) {
      throw new ForbiddenException(
        'No tienes permiso para iniciar una conversación',
      );
    }

    const existing = await this.conversations
      .createQueryBuilder('conversation')
      .innerJoin(
        ConversationMember,
        'member',
        'member.conversation_id = conversation.id AND member.user_id = :userId',
        { userId },
      )
      .where('conversation.department_id = :departmentId', {
        departmentId: dto.departmentId,
      })
      .andWhere('conversation.archived_at IS NULL')
      .getOne();

    if (existing) {
      return this.getView(existing.id);
    }

    const conversation = await this.conversations.save(
      this.conversations.create({
        type: 'department',
        departmentId: department.id,
        title: dto.title ?? department.name,
        createdBy: userId,
      }),
    );

    const managerIds = await this.departmentsService.getManagerIds(
      department.id,
    );
    const memberIds = [...new Set([userId, ...managerIds])];

    await this.members.insert(
      memberIds.map((memberId) => ({
        conversationId: conversation.id,
        userId: memberId,
      })),
    );

    await this.audit.record({
      eventTypeCode: 'chat.conversation_started',
      actorUserId: userId,
      resourceType: 'chat_conversation',
      resourceId: conversation.id,
      succeeded: true,
      payload: { departmentId: department.id },
    });

    return this.getView(conversation.id);
  }

  async listForUser(userId: string): Promise<ConversationView[]> {
    return this.conversations.query<ConversationView[]>(
      `SELECT c.id,
              c.type,
              c.department_id AS "departmentId",
              d.name AS "departmentName",
              c.title,
              c.created_by AS "createdBy",
              creator.display_name AS "createdByName",
              creator.email AS "createdByEmail",
              c.assigned_to AS "assignedTo",
              assignee.display_name AS "assignedToName",
              assignee.email AS "assignedToEmail",
              c.created_at AS "createdAt",
              c.updated_at AS "updatedAt",
              (SELECT m.body
                 FROM chat_messages m
                WHERE m.conversation_id = c.id
                  AND m.deleted_at IS NULL
                ORDER BY m.created_at DESC
                LIMIT 1) AS "lastMessage",
              (SELECT m.created_at
                 FROM chat_messages m
                WHERE m.conversation_id = c.id
                  AND m.deleted_at IS NULL
                ORDER BY m.created_at DESC
                LIMIT 1) AS "lastMessageAt",
              (SELECT count(*)::int
                 FROM chat_messages m
                WHERE m.conversation_id = c.id
                  AND m.deleted_at IS NULL
                  AND m.created_at > COALESCE(cm.last_read_at, c.created_at))
                AS "unread"
         FROM chat_conversations c
         LEFT JOIN departments d ON d.id = c.department_id
         LEFT JOIN users creator ON creator.id = c.created_by
         LEFT JOIN users assignee ON assignee.id = c.assigned_to
         LEFT JOIN chat_conversation_members cm
                ON cm.conversation_id = c.id AND cm.user_id = $1
        WHERE c.archived_at IS NULL
          AND (
                cm.user_id IS NOT NULL
                OR c.department_id IN (
                    SELECT department_id
                      FROM department_managers
                     WHERE user_id = $1
                )
              )
        ORDER BY c.updated_at DESC`,
      [userId],
    );
  }

  async getView(conversationId: string): Promise<ConversationView> {
    const conversation = await this.conversations.findOneBy({
      id: conversationId,
    });
    if (!conversation) {
      throw new NotFoundException(
        `No existe la conversación ${conversationId}`,
      );
    }

    const [view] = await this.conversations.query<ConversationView[]>(
      `SELECT c.id,
              c.type,
              c.department_id AS "departmentId",
              d.name AS "departmentName",
              c.title,
              c.created_by AS "createdBy",
              creator.display_name AS "createdByName",
              creator.email AS "createdByEmail",
              c.assigned_to AS "assignedTo",
              assignee.display_name AS "assignedToName",
              assignee.email AS "assignedToEmail",
              c.created_at AS "createdAt",
              c.updated_at AS "updatedAt",
              (SELECT m.body
                 FROM chat_messages m
                WHERE m.conversation_id = c.id
                  AND m.deleted_at IS NULL
                ORDER BY m.created_at DESC
                LIMIT 1) AS "lastMessage",
              (SELECT m.created_at
                 FROM chat_messages m
                WHERE m.conversation_id = c.id
                  AND m.deleted_at IS NULL
                ORDER BY m.created_at DESC
                LIMIT 1) AS "lastMessageAt",
              0 AS "unread"
         FROM chat_conversations c
         LEFT JOIN departments d ON d.id = c.department_id
         LEFT JOIN users creator ON creator.id = c.created_by
         LEFT JOIN users assignee ON assignee.id = c.assigned_to
        WHERE c.id = $1`,
      [conversationId],
    );

    return view;
  }

  async listMessages(
    userId: string,
    conversationId: string,
    query: QueryMessagesDto,
  ): Promise<PaginatedResult<any>> {
    await this.assertMembership(userId, conversationId);

    const page = query.page ?? 1;
    const limit = query.limit ?? 30;

    const qb = this.messages.createQueryBuilder('m')
      .leftJoin('users', 'u', 'u.id = m.sender_user_id')
      .select([
        'm.id AS id',
        'm.conversation_id AS "conversationId"',
        'm.sender_user_id AS "senderUserId"',
        'm.body AS body',
        'm.attachments AS attachments',
        'm.created_at AS "createdAt"',
        'm.edited_at AS "editedAt"',
        'u.display_name AS "senderDisplayName"',
        'u.email AS "senderEmail"',
      ])
      .where('m.conversation_id = :conversationId', { conversationId })
      .andWhere('m.deleted_at IS NULL')
      .orderBy('m.created_at', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit);

    const [data, total] = await Promise.all([
      qb.getRawMany(),
      this.messages.count({ where: { conversationId, deletedAt: IsNull() } as any }),
    ]);

    return {
      data,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async sendMessage(
    userId: string,
    conversationId: string,
    dto: SendMessageDto,
  ): Promise<Message> {
    const conversation = await this.assertMembership(userId, conversationId);

    // Solo el gestor responsable puede responder. El primer gestor que
    // contesta toma la conversación; los demás quedan en solo lectura.
    const isManager = conversation.departmentId
      ? await this.departmentsService.isManager(
          userId,
          conversation.departmentId,
        )
      : false;

    if (isManager && conversation.createdBy !== userId) {
      if (!conversation.assignedTo) {
        const claim = await this.conversations
          .createQueryBuilder()
          .update(Conversation)
          .set({ assignedTo: userId })
          .where('id = :id', { id: conversationId })
          .andWhere('assigned_to IS NULL')
          .execute();

        if (!claim.affected) {
          throw new ForbiddenException(
            'Esta conversación ya está siendo atendida por otro gestor',
          );
        }

        conversation.assignedTo = userId;
      } else if (conversation.assignedTo !== userId) {
        throw new ForbiddenException(
          'Esta conversación está siendo atendida por otro gestor',
        );
      }
    }

    const message = await this.messages.save(
      this.messages.create({
        conversationId,
        senderUserId: userId,
        body: dto.body,
        attachments: (dto.attachments ?? []) as unknown as Record<
          string,
          unknown
        >[],
      }),
    );

    conversation.updatedAt = new Date();
    await this.conversations.save(conversation);

    await this.audit.record({
      eventTypeCode: 'chat.message_sent',
      actorUserId: userId,
      resourceType: 'chat_conversation',
      resourceId: conversationId,
      succeeded: true,
      payload: { messageId: message.id },
    });

    void this.notifyOtherMembers(conversationId, userId, dto.body).catch(
      (error) =>
        this.logger.error(
          'No se pudieron enviar las notificaciones del chat',
          error instanceof Error ? error.stack : String(error),
        ),
    );

    return message;
  }

  async markRead(
    userId: string,
    conversationId: string,
  ): Promise<{ lastReadAt: Date }> {
    await this.assertMembership(userId, conversationId);

    const lastReadAt = new Date();
    await this.members.update({ conversationId, userId }, { lastReadAt });

    return { lastReadAt };
  }

  async archive(userId: string, conversationId: string): Promise<void> {
    const conversation = await this.assertMembership(userId, conversationId);

    conversation.archivedAt = new Date();
    await this.conversations.save(conversation);

    await this.audit.record({
      eventTypeCode: 'chat.conversation_archived',
      actorUserId: userId,
      resourceType: 'chat_conversation',
      resourceId: conversationId,
      succeeded: true,
    });
  }

  async assertMembership(
    userId: string,
    conversationId: string,
  ): Promise<Conversation> {
    const conversation = await this.conversations.findOneBy({
      id: conversationId,
    });
    if (!conversation || conversation.archivedAt) {
      throw new NotFoundException(
        `No existe la conversación ${conversationId}`,
      );
    }

    const member = await this.members.findOneBy({
      conversationId,
      userId,
    });
    if (member) {
      return conversation;
    }

    if (
      conversation.departmentId &&
      (await this.departmentsService.isManager(
        userId,
        conversation.departmentId,
      ))
    ) {
      await this.members.insert({ conversationId, userId });
      return conversation;
    }

    throw new ForbiddenException('No participas en esta conversación');
  }

  async getMemberIds(conversationId: string): Promise<string[]> {
    const rows = await this.members.find({
      where: { conversationId },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }

  private async notifyOtherMembers(
    conversationId: string,
    senderId: string,
    body: string,
  ): Promise<void> {
    const memberIds = await this.getMemberIds(conversationId);
    const recipients = memberIds.filter((memberId) => memberId !== senderId);

    await Promise.allSettled(
      recipients.map((recipientId) =>
        this.notifications.sendToUser(
          {
            userId: recipientId,
            title: 'Nuevo mensaje en UTT Connect',
            body: body.slice(0, 160),
            type: 'chat',
            data: { conversationId },
          },
          senderId,
        ),
      ),
    );
  }
}
