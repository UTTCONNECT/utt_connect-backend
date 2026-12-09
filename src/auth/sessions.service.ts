import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import {
  DataSource,
  IsNull,
  MoreThan,
  Repository,
} from 'typeorm';
import { RequestContext } from '../common/utils/request-context.util';
import { UserSession } from './entities/user-session.entity';

const DEFAULT_MAX_ACTIVE_SESSIONS = 2;

/**
 * Gestiona las sesiones activas de los usuarios.
 *
 * Política adoptada (ADR-001): se permiten como máximo dos sesiones
 * concurrentes y el tercer inicio de sesión se rechaza; nunca se expulsa
 * silenciosamente a la sesión más antigua.
 */
@Injectable()
export class SessionsService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly config: ConfigService,
  ) {}

  async create(
    userId: string,
    ctx: RequestContext,
    expiresAt: Date,
  ): Promise<UserSession> {
    return this.dataSource.transaction(async (manager) => {
      // Serializa inicios de sesión simultáneos del mismo usuario para que el
      // conteo y la inserción sean atómicos incluso con dos peticiones a la vez.
      await manager.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
        userId,
      ]);

      const active = await manager.count(UserSession, {
        where: {
          userId,
          revokedAt: IsNull(),
          expiresAt: MoreThan(new Date()),
        },
      });

      const limit = this.maxActiveSessions;
      if (active >= limit) {
        throw new ConflictException(
          `Límite de ${limit} sesiones activas alcanzado. ` +
            'Cierra sesión en otro dispositivo e inténtalo de nuevo.',
        );
      }

      const session = manager.create(UserSession, {
        userId,
        jti: randomUUID(),
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        expiresAt,
      });

      return manager.save(session);
    });
  }

  async isActive(jti: string, userId: string): Promise<boolean> {
    if (!jti || !userId) {
      return false;
    }

    const count = await this.repository().count({
      where: {
        jti,
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });

    return count > 0;
  }

  async revoke(jti: string, reason = 'logout'): Promise<void> {
    if (!jti) {
      return;
    }

    await this.repository().update(
      { jti, revokedAt: IsNull() },
      { revokedAt: new Date(), revokedReason: reason.slice(0, 64) },
    );
  }

  async countActive(userId: string): Promise<number> {
    return this.repository().count({
      where: {
        userId,
        revokedAt: IsNull(),
        expiresAt: MoreThan(new Date()),
      },
    });
  }

  private repository(): Repository<UserSession> {
    return this.dataSource.getRepository(UserSession);
  }

  private get maxActiveSessions(): number {
    const configured = this.config.get<number>('auth.maxActiveSessions');
    return Number.isInteger(configured) && (configured ?? 0) > 0
      ? (configured as number)
      : DEFAULT_MAX_ACTIVE_SESSIONS;
  }
}
