import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { PaginatedResult } from '../common/interfaces/paginated-result.interface';
import { User } from '../users/entities/user.entity';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import {
  BroadcastNotificationDto,
  SendNotificationDto,
} from './dto/send-notification.dto';
import { DeviceToken } from './entities/device-token.entity';
import { Notification } from './entities/notification.entity';
import { FcmService, PushResult } from './fcm.service';

export interface DeliverySummary {
  recipients: number;
  notifications: number;
  push: PushResult;
}

@Injectable()
export class NotificationsService {
  constructor(
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
    @InjectRepository(DeviceToken)
    private readonly deviceTokens: Repository<DeviceToken>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    private readonly fcm: FcmService,
    private readonly audit: AuditService,
  ) {}

  async registerDeviceToken(
    userId: string,
    dto: RegisterDeviceTokenDto,
  ): Promise<DeviceToken> {
    const rows = await this.deviceTokens.query<DeviceToken[]>(
      `INSERT INTO device_tokens (user_id, token, platform, last_seen_at)
       VALUES ($1, $2, $3, now())
       ON CONFLICT (token)
       DO UPDATE SET user_id = EXCLUDED.user_id,
                     platform = EXCLUDED.platform,
                     last_seen_at = now()
       RETURNING id, user_id AS "userId", token, platform,
                 created_at AS "createdAt", last_seen_at AS "lastSeenAt"`,
      [userId, dto.token, dto.platform ?? 'web'],
    );

    return rows[0];
  }

  async unregisterDeviceToken(userId: string, token: string): Promise<void> {
    const result = await this.deviceTokens.delete({ userId, token });
    if (!result.affected) {
      throw new NotFoundException('El token no está registrado');
    }
  }

  async listMine(
    userId: string,
    query: QueryNotificationsDto,
  ): Promise<PaginatedResult<Notification>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [data, total] = await this.notifications.findAndCount({
      where: {
        userId,
        ...(query.unreadOnly ? { readAt: IsNull() } : {}),
      },
      order: { createdAt: 'DESC' },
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

  async unreadCount(userId: string): Promise<{ unread: number }> {
    const unread = await this.notifications.countBy({
      userId,
      readAt: IsNull(),
    });
    return { unread };
  }

  async markRead(userId: string, id: string): Promise<Notification> {
    const notification = await this.notifications.findOneBy({ id, userId });
    if (!notification) {
      throw new NotFoundException(`No existe la notificación ${id}`);
    }

    if (!notification.readAt) {
      notification.readAt = new Date();
      await this.notifications.save(notification);
    }

    return notification;
  }

  async markAllRead(userId: string): Promise<{ updated: number }> {
    const result = await this.notifications.update(
      { userId, readAt: IsNull() },
      { readAt: new Date() },
    );
    return { updated: result.affected ?? 0 };
  }

  async sendToUser(
    dto: SendNotificationDto,
    actorId: string | null,
  ): Promise<{ notification: Notification; push: PushResult }> {
    const user = await this.users.findOneBy({ id: dto.userId });
    if (!user) {
      throw new NotFoundException(`No existe el usuario ${dto.userId}`);
    }

    const notification = await this.notifications.save(
      this.notifications.create({
        userId: dto.userId,
        type: dto.type ?? 'general',
        title: dto.title,
        body: dto.body,
        data: dto.data ?? {},
      }),
    );

    const tokens = await this.deviceTokens.find({
      where: { userId: dto.userId },
      select: { token: true },
    });

    const push = await this.fcm.sendToTokens(
      tokens.map((row) => row.token),
      dto.title,
      dto.body,
      this.toFcmData(dto.data),
    );

    await this.removeInvalidTokens(push.invalidTokens);

    await this.audit.record({
      eventTypeCode: 'notification.sent',
      actorUserId: actorId,
      subjectUserId: dto.userId,
      resourceType: 'notification',
      resourceId: notification.id,
      succeeded: true,
      payload: { type: notification.type, push },
    });

    return { notification, push };
  }

  async broadcast(
    dto: BroadcastNotificationDto,
    actorId: string | null,
  ): Promise<DeliverySummary> {
    const users = await this.users.find({
      where: { statusCode: 'active' },
      select: { id: true },
    });

    if (users.length === 0) {
      return {
        recipients: 0,
        notifications: 0,
        push: { successCount: 0, failureCount: 0, invalidTokens: [] },
      };
    }

    const rows = users.map((user) =>
      this.notifications.create({
        userId: user.id,
        type: dto.type ?? 'broadcast',
        title: dto.title,
        body: dto.body,
        data: dto.data ?? {},
      }),
    );

    const saved = await this.notifications.save(rows, { chunk: 500 });

    const tokenRows = await this.deviceTokens.query<{ token: string }[]>(
      `SELECT dt.token
         FROM device_tokens dt
         JOIN users u ON u.id = dt.user_id
        WHERE u.status_code = 'active'
          AND u.deleted_at IS NULL`,
    );

    const push = await this.fcm.sendToTokens(
      tokenRows.map((row) => row.token),
      dto.title,
      dto.body,
      this.toFcmData(dto.data),
    );

    await this.removeInvalidTokens(push.invalidTokens);

    await this.audit.record({
      eventTypeCode: 'notification.broadcast',
      actorUserId: actorId,
      resourceType: 'notification',
      succeeded: true,
      payload: {
        type: dto.type ?? 'broadcast',
        recipients: users.length,
        successCount: push.successCount,
        failureCount: push.failureCount,
      },
    });

    return {
      recipients: users.length,
      notifications: saved.length,
      push,
    };
  }

  private async removeInvalidTokens(tokens: string[]): Promise<void> {
    if (tokens.length === 0) {
      return;
    }
    await this.deviceTokens.delete({ token: In(tokens) });
  }

  private toFcmData(data?: Record<string, unknown>): Record<string, string> {
    if (!data) {
      return {};
    }

    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [
        key,
        typeof value === 'string' ? value : JSON.stringify(value),
      ]),
    );
  }
}
