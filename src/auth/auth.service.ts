import {
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { In, IsNull, Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service';
import { parseDurationToMs } from '../common/utils/duration.util';
import {
  describeAllowedEmailDomains,
  isInstitutionalEmail,
} from '../common/utils/email-domain.util';
import { RequestContext } from '../common/utils/request-context.util';
import { RbacService } from '../rbac/rbac.service';
import { User } from '../users/entities/user.entity';
import { RequestMagicLinkDto } from './dto/request-magic-link.dto';
import { VerifyMagicLinkDto } from './dto/verify-magic-link.dto';
import { IdentityProvider } from './entities/identity-provider.entity';
import { MagicLinkRequest } from './entities/magic-link-request.entity';
import { UserIdentity } from './entities/user-identity.entity';
import { UserSession } from './entities/user-session.entity';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { FirebaseService } from './firebase.service';
import { SessionsService } from './sessions.service';

export interface AuthUser {
  id: string;
  email: string;
  displayName: string | null;
  status: string;
  emailVerifiedAt: Date | null;
}

export interface AuthResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: string;
  user: AuthUser;
  roles: string[];
  permissions: string[];
}

export interface MagicLinkResult {
  correlationId: string;
  expiresAt: Date;
  devLink?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(UserIdentity)
    private readonly identities: Repository<UserIdentity>,
    @InjectRepository(IdentityProvider)
    private readonly providers: Repository<IdentityProvider>,
    @InjectRepository(MagicLinkRequest)
    private readonly links: Repository<MagicLinkRequest>,
    private readonly firebase: FirebaseService,
    private readonly rbac: RbacService,
    private readonly audit: AuditService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly sessions: SessionsService,
  ) {}

  async requestMagicLink(
    dto: RequestMagicLinkDto,
    ctx: RequestContext,
  ): Promise<MagicLinkResult> {
    const correlationId = randomUUID();
    const ttl = this.config.get<number>('app.magicLinkTtlMinutes') ?? 15;
    const frontendUrl = this.config.get<string>('app.frontendUrl');
    const continueUrl = `${frontendUrl}/auth/callback?correlationId=${correlationId}`;
    const existingUser = await this.users.findOneBy({ email: dto.email });

    const request = await this.links.save(
      this.links.create({
        userId: existingUser?.id ?? null,
        email: dto.email,
        statusCode: 'requested',
        correlationId,
        continueUrl,
        requestedIp: ctx.ip,
        userAgent: ctx.userAgent,
        expiresAt: new Date(Date.now() + ttl * 60_000),
        metadata: {},
      }),
    );

    await this.audit.record({
      eventTypeCode: 'auth.magic_link_requested',
      actorUserId: existingUser?.id ?? null,
      subjectUserId: existingUser?.id ?? null,
      magicLinkRequestId: request.id,
      correlationId,
      sourceIp: ctx.ip,
      userAgent: ctx.userAgent,
      succeeded: true,
      payload: { email: dto.email },
    });

    let devLink: string | undefined;
    try {
      devLink = await this.firebase.generateSignInLink(dto.email, continueUrl);
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      await this.links.update(request.id, {
        statusCode: 'failed',
        failureCode: 'FIREBASE_LINK_FAILED',
        failureDetail: detail.slice(0, 500),
      });
      this.logger.error(`No se pudo generar el enlace mágico para ${dto.email}`, error instanceof Error ? error.stack : undefined);
      throw new Error('No se pudo generar el enlace de acceso. Intenta de nuevo.');
    }

    let emailSent = false;
    try {
      emailSent = await this.firebase.sendSignInEmail(dto.email, continueUrl);
    } catch (error) {
      this.logger.warn(`No se pudo enviar correo mágico a ${dto.email}; se usará devLink. ${error instanceof Error ? error.message : String(error)}`);
    }

    try {

      await this.links.update(request.id, {
        statusCode: 'sent',
        sentAt: new Date(),
        metadata: {
          emailSent,
          transport: emailSent ? 'firebase-email' : 'dev-link',
        },
      });

      await this.audit.record({
        eventTypeCode: 'auth.magic_link_sent',
        actorUserId: existingUser?.id ?? null,
        subjectUserId: existingUser?.id ?? null,
        magicLinkRequestId: request.id,
        correlationId,
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: true,
        payload: { emailSent },
      });

      // Link directo al callback del frontend (evita que Firebase action handler consuma el oobCode).
      let callbackLink = devLink;
      try {
        const u = new URL(devLink);
        const oobCode = u.searchParams.get('oobCode');
        const apiKey = u.searchParams.get('apiKey');
        if (oobCode) {
          const cb = new URL(`${this.config.get<string>('app.frontendUrl')}/auth/callback`);
          cb.searchParams.set('oobCode', oobCode);
          if (apiKey) cb.searchParams.set('apiKey', apiKey);
          cb.searchParams.set('email', dto.email);
          cb.searchParams.set('correlationId', correlationId);
          callbackLink = cb.toString();
        }
      } catch {}

      return {
        correlationId,
        expiresAt: request.expiresAt,
        ...(callbackLink ? { devLink: callbackLink } : {}),
      };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      await this.links.update(request.id, {
        statusCode: 'failed',
        failureCode: 'FIREBASE_SEND_FAILED',
        failureDetail: detail.slice(0, 500),
      });

      await this.audit.record({
        eventTypeCode: 'auth.magic_link_requested',
        actorUserId: existingUser?.id ?? null,
        subjectUserId: existingUser?.id ?? null,
        magicLinkRequestId: request.id,
        correlationId,
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: false,
        payload: { reason: 'firebase_send_failed' },
      });

      this.logger.error(
        `No se pudo generar el enlace mágico para ${dto.email}`,
        detail,
      );

      // Se responde 202 igualmente para no revelar si el correo existe.
      return { correlationId, expiresAt: request.expiresAt };
    }
  }

  async verify(
    dto: VerifyMagicLinkDto,
    ctx: RequestContext,
  ): Promise<AuthResult> {
    const now = new Date();

    let decoded: DecodedIdToken;
    try {
      decoded = await this.firebase.verifyIdToken(dto.idToken);
    } catch {
      await this.audit.record({
        eventTypeCode: 'auth.login_failed',
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: false,
        payload: { reason: 'invalid_token' },
      });
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email || !isInstitutionalEmail(email)) {
      await this.audit.record({
        eventTypeCode: 'auth.login_failed',
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: false,
        payload: { reason: 'invalid_domain' },
      });
      throw new ForbiddenException(
        `Solo se aceptan correos institucionales (${describeAllowedEmailDomains()})`,
      );
    }

    if (!decoded.email_verified) {
      await this.audit.record({
        eventTypeCode: 'auth.login_failed',
        actorUserId: null,
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: false,
        payload: { reason: 'email_not_verified' },
      });
      throw new ForbiddenException('El correo todavía no está verificado');
    }

    const provider =
      (await this.providers.findOneBy({ code: 'firebase' })) ??
      (await this.providers.save(
        this.providers.create({
          code: 'firebase',
          description: 'Firebase Authentication',
        }),
      ));

    const identity = await this.identities.findOneBy({
      providerId: provider.id,
      providerSubject: decoded.uid,
    });

    let user =
      (identity && (await this.users.findOneBy({ id: identity.userId }))) ||
      (await this.users.findOneBy({ email }));

    if (
      user &&
      (user.statusCode === 'suspended' || user.statusCode === 'disabled')
    ) {
      await this.audit.record({
        eventTypeCode: 'auth.login_failed',
        actorUserId: user.id,
        subjectUserId: user.id,
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: false,
        payload: { reason: 'account_not_active', status: user.statusCode },
      });
      throw new ForbiddenException(
        'La cuenta está suspendida o deshabilitada. Contacta a administración.',
      );
    }

    const rawDisplayName: unknown = decoded.name;
    const displayName =
      typeof rawDisplayName === 'string' ? rawDisplayName : null;

    if (!user) {
      user = await this.users.save(
        this.users.create({
          email,
          displayName,
          statusCode: 'active',
          emailVerifiedAt: now,
          lastLoginAt: now,
        }),
      );

      await this.audit.record({
        eventTypeCode: 'user.created',
        actorUserId: user.id,
        subjectUserId: user.id,
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: true,
        payload: { email, provider: 'firebase' },
      });
    } else {
      user.displayName = user.displayName ?? displayName;
      user.statusCode =
        user.statusCode === 'pending' ? 'active' : user.statusCode;
      user.emailVerifiedAt = user.emailVerifiedAt ?? now;
      user.lastLoginAt = now;
      user = await this.users.save(user);
    }

    const userIdentity =
      identity ??
      (await this.identities.findOneBy({
        userId: user.id,
        providerId: provider.id,
      }));

    const claimsSnapshot = { ...decoded } as unknown as Record<string, unknown>;

    if (userIdentity) {
      userIdentity.providerSubject = decoded.uid;
      userIdentity.providerEmail = email;
      userIdentity.claimsSnapshot = claimsSnapshot;
      userIdentity.lastVerifiedAt = now;
      await this.identities.save(userIdentity);
    } else {
      await this.identities.save(
        this.identities.create({
          userId: user.id,
          providerId: provider.id,
          providerSubject: decoded.uid,
          providerEmail: email,
          claimsSnapshot,
          lastVerifiedAt: now,
        }),
      );
    }

    // Cierra la solicitud pendiente más reciente del correo.
    const pendingLink = await this.links.findOne({
      where: {
        email,
        statusCode: In(['requested', 'sent']),
        consumedAt: IsNull(),
      },
      order: { requestedAt: 'DESC' },
    });

    if (pendingLink) {
      if (pendingLink.expiresAt.getTime() > now.getTime()) {
        await this.links.update(pendingLink.id, {
          statusCode: 'consumed',
          consumedAt: now,
        });
      } else {
        await this.links.update(pendingLink.id, { statusCode: 'expired' });
        await this.audit.record({
          eventTypeCode: 'auth.link_expired',
          actorUserId: user.id,
          subjectUserId: user.id,
          magicLinkRequestId: pendingLink.id,
          correlationId: pendingLink.correlationId,
          sourceIp: ctx.ip,
          userAgent: ctx.userAgent,
          succeeded: false,
        });
      }
    }

    const roles = await this.rbac.ensureDefaultRole(user.id);
    const permissions = await this.rbac.getEffectivePermissions(user.id);
    const expiresIn = this.config.get<string>('jwt.expiresIn') ?? '1h';

    const session = await this.createSession(user.id, ctx, expiresIn);

    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      email: user.email,
      roles,
      jti: session.jti,
    });

    await this.audit.record({
      eventTypeCode: 'auth.login_succeeded',
      actorUserId: user.id,
      subjectUserId: user.id,
      magicLinkRequestId: pendingLink?.id ?? null,
      correlationId: pendingLink?.correlationId ?? randomUUID(),
      sourceIp: ctx.ip,
      userAgent: ctx.userAgent,
      succeeded: true,
      payload: { method: 'magic_link' },
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: this.toAuthUser(user),
      roles,
      permissions,
    };
  }

  async devLogin(email: string, correlationId: string, ctx: RequestContext) {
    const normalized = email.trim().toLowerCase();
    if (!isInstitutionalEmail(normalized)) {
      throw new UnauthorizedException('Correo no permitido');
    }
    const link = await this.links.findOne({ where: { correlationId } as any });
    if (!link || String((link as any).email).toLowerCase() !== normalized) {
      throw new UnauthorizedException('Enlace inválido');
    }
    if (new Date((link as any).expiresAt).getTime() < Date.now()) {
      throw new UnauthorizedException('El enlace expiró');
    }

    let user = await this.users.findOne({ where: { email: normalized as any } as any });
    const now = new Date();
    if (!user) {
      user = await this.users.save(
        this.users.create({
          email: normalized,
          displayName: null,
          statusCode: 'active',
          emailVerifiedAt: now,
          lastLoginAt: now,
        } as any) as any,
      ) as any;
    } else {
      (user as any).emailVerifiedAt = (user as any).emailVerifiedAt ?? now;
      if ((user as any).statusCode === 'pending') (user as any).statusCode = 'active';
      (user as any).lastLoginAt = now;
      user = await this.users.save(user as any);
    }

    await this.links.update((link as any).id, { statusCode: 'consumed', consumedAt: now } as any);

    const roles = await this.rbac.ensureDefaultRole((user as any).id);
    const permissions = await this.rbac.getEffectivePermissions((user as any).id);
    const expiresIn = this.config.get<string>('jwt.expiresIn') ?? '1h';
    const session = await this.createSession((user as any).id, ctx, expiresIn);

    const accessToken = await this.jwt.signAsync({
      sub: (user as any).id,
      email: (user as any).email,
      roles,
      jti: (session as any).jti,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: this.toAuthUser(user as any),
      roles,
      permissions,
    };
  }

  async me(userId: string): Promise<{
    user: AuthUser;
    roles: string[];
    permissions: string[];
  }> {
    const user = await this.users.findOneBy({ id: userId });
    if (!user) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    const { roles, permissions } = await this.rbac.getAuthorization(user.id);
    return { user: this.toAuthUser(user), roles, permissions };
  }

  async logout(
    userId: string,
    jti: string,
    ctx: RequestContext,
  ): Promise<void> {
    await this.sessions.revoke(jti, 'logout');

    await this.audit.record({
      eventTypeCode: 'auth.logout',
      actorUserId: userId,
      subjectUserId: userId,
      sourceIp: ctx.ip,
      userAgent: ctx.userAgent,
      succeeded: true,
    });
  }

  /**
   * Crea la sesión del usuario aplicando el límite de sesiones concurrentes.
   * Si se alcanza el límite, registra el intento fallido y propaga el 409.
   */
  private async createSession(
    userId: string,
    ctx: RequestContext,
    expiresIn: string,
  ): Promise<UserSession> {
    try {
      return await this.sessions.create(
        userId,
        ctx,
        new Date(Date.now() + parseDurationToMs(expiresIn)),
      );
    } catch (error) {
      if (error instanceof ConflictException) {
        await this.audit.record({
          eventTypeCode: 'auth.login_failed',
          actorUserId: userId,
          subjectUserId: userId,
          sourceIp: ctx.ip,
          userAgent: ctx.userAgent,
          succeeded: false,
          payload: { reason: 'session_limit_reached' },
        });
      }
      throw error;
    }
  }

  private toAuthUser(user: User): AuthUser {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      status: user.statusCode,
      emailVerifiedAt: user.emailVerifiedAt,
    };
  }
}
