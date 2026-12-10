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
import { createHash, randomBytes, randomUUID } from 'node:crypto';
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
import { MailService } from './mail.service';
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
    private readonly mail: MailService,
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
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    const callbackLink = `${frontendUrl}/auth/callback?token=${encodeURIComponent(token)}&correlationId=${encodeURIComponent(correlationId)}&email=${encodeURIComponent(dto.email)}`;

    const existingUser = await this.users.findOne({ where: { email: dto.email as any } as any });

    const request: any = await this.links.save(
      this.links.create({
        userId: (existingUser as any)?.id ?? null,
        email: dto.email,
        statusCode: 'requested',
        correlationId,
        continueUrl: callbackLink,
        tokenHash,
        requestedIp: ctx.ip,
        userAgent: ctx.userAgent,
        expiresAt: new Date(Date.now() + ttl * 60_000),
        metadata: { transport: 'native' },
      } as any),
    );

    await this.audit.record({
      eventTypeCode: 'auth.magic_link_requested',
      actorUserId: (existingUser as any)?.id ?? null,
      subjectUserId: (existingUser as any)?.id ?? null,
      magicLinkRequestId: request.id,
      correlationId,
      sourceIp: ctx.ip,
      userAgent: ctx.userAgent,
      succeeded: true,
      payload: { email: dto.email, transport: 'native' },
    } as any);

    let emailSent = false;
    try {
      emailSent = await this.mail.sendMagicLink(dto.email, callbackLink);
    } catch (error) {
      this.logger.warn(`No se pudo enviar correo mágico a ${dto.email}: ${error instanceof Error ? error.message : String(error)}`);
    }

    await this.links.update(request.id, {
      statusCode: emailSent ? 'sent' : 'requested',
      sentAt: emailSent ? new Date() : null,
      failureCode: emailSent ? null : (this.mail.isConfigured() ? 'MAIL_SEND_FAILED' : null),
      failureDetail: null,
      metadata: { emailSent, transport: emailSent ? 'smtp' : 'dev-link' },
    } as any);

    await this.audit.record({
      eventTypeCode: 'auth.magic_link_sent',
      actorUserId: (existingUser as any)?.id ?? null,
      subjectUserId: (existingUser as any)?.id ?? null,
      magicLinkRequestId: request.id,
      correlationId,
      sourceIp: ctx.ip,
      userAgent: ctx.userAgent,
      succeeded: true,
      payload: { emailSent, transport: emailSent ? 'smtp' : 'dev-link' },
    } as any);

    return {
      correlationId,
      expiresAt: (request as any).expiresAt,
      // Se devuelve el link cuando no hay SMTP configurado (demo/desarrollo) o como respaldo.
      ...(!emailSent ? { devLink: callbackLink } : {}),
    };
  }

  async verify(
    dto: VerifyMagicLinkDto,
    ctx: RequestContext,
  ): Promise<AuthResult> {
    // Flujo nativo (sin Firebase): token + correlationId + email
    if (dto.token && dto.correlationId && dto.email) {
      const email = dto.email.trim().toLowerCase();
      if (!isInstitutionalEmail(email)) {
        throw new ForbiddenException(`Solo se aceptan correos (${describeAllowedEmailDomains()})`);
      }
      const link = await this.links.findOne({ where: { correlationId: dto.correlationId } as any });
      if (!link || String((link as any).email).toLowerCase() !== email) {
        throw new UnauthorizedException('Enlace inválido');
      }
      if ((link as any).consumedAt) {
        throw new UnauthorizedException('Este enlace ya fue utilizado. Solicita uno nuevo.');
      }
      if (new Date((link as any).expiresAt).getTime() < Date.now()) {
        throw new UnauthorizedException('El enlace expiró. Solicita uno nuevo.');
      }
      const tokenHash = createHash('sha256').update(dto.token).digest('hex');
      if (!link.tokenHash || link.tokenHash !== tokenHash) {
        throw new UnauthorizedException('Enlace inválido o manipulado.');
      }

      const now = new Date();
      let user = await this.users.findOne({ where: { email: email as any } as any });
      if (!user) {
        user = await this.users.save(
          this.users.create({
            email,
            displayName: null,
            statusCode: 'active',
            emailVerifiedAt: now,
            lastLoginAt: now,
          } as any) as any,
        ) as any;
        await this.audit.record({
          eventTypeCode: 'user.created',
          actorUserId: (user as any).id,
          subjectUserId: (user as any).id,
          sourceIp: ctx.ip,
          userAgent: ctx.userAgent,
          succeeded: true,
          payload: { email, provider: 'native_magic_link' },
        } as any);
      } else {
        if ((user as any).statusCode === 'suspended' || (user as any).statusCode === 'disabled') {
          throw new ForbiddenException('La cuenta está suspendida o deshabilitada. Contacta a administración.');
        }
        (user as any).emailVerifiedAt = (user as any).emailVerifiedAt ?? now;
        if ((user as any).statusCode === 'pending') (user as any).statusCode = 'active';
        (user as any).lastLoginAt = now;
        user = await this.users.save(user as any) as any;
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
      } as any);

      await this.audit.record({
        eventTypeCode: 'auth.login_succeeded',
        actorUserId: (user as any).id,
        subjectUserId: (user as any).id,
        magicLinkRequestId: (link as any).id,
        correlationId: (link as any).correlationId,
        sourceIp: ctx.ip,
        userAgent: ctx.userAgent,
        succeeded: true,
        payload: { method: 'native_magic_link' },
      } as any);

      return {
        accessToken,
        tokenType: 'Bearer',
        expiresIn,
        user: this.toAuthUser(user as any),
        roles,
        permissions,
      };
    }

    // Flujo legacy Firebase (idToken)
    if (!dto.idToken) {
      throw new UnauthorizedException('Faltan datos para verificar el enlace.');
    }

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
      } as any);
      throw new UnauthorizedException('Token inválido o expirado');
    }

    const email = (decoded.email ?? '').trim().toLowerCase();
    if (!email || !isInstitutionalEmail(email)) {
      throw new ForbiddenException(`Solo se aceptan correos institucionales (${describeAllowedEmailDomains()})`);
    }
    if (!decoded.email_verified) {
      throw new ForbiddenException('El correo todavía no está verificado');
    }

    const provider =
      (await this.providers.findOneBy({ code: 'firebase' } as any)) ??
      (await this.providers.save(this.providers.create({ code: 'firebase', description: 'Firebase Authentication' } as any) as any));

    const identity = await this.identities.findOneBy({ providerId: (provider as any).id, providerSubject: decoded.uid } as any);
    let user =
      (identity && (await this.users.findOneBy({ id: (identity as any).userId } as any))) ||
      (await this.users.findOneBy({ email } as any));

    if (user && ((user as any).statusCode === 'suspended' || (user as any).statusCode === 'disabled')) {
      throw new ForbiddenException('La cuenta está suspendida o deshabilitada. Contacta a administración.');
    }

    const rawDisplayName: unknown = (decoded as any).name;
    const displayName = typeof rawDisplayName === 'string' ? rawDisplayName : null;

    if (!user) {
      user = await this.users.save(this.users.create({ email, displayName, statusCode: 'active', emailVerifiedAt: now, lastLoginAt: now } as any) as any) as any;
    } else {
      (user as any).displayName = (user as any).displayName ?? displayName;
      (user as any).statusCode = (user as any).statusCode === 'pending' ? 'active' : (user as any).statusCode;
      (user as any).emailVerifiedAt = (user as any).emailVerifiedAt ?? now;
      (user as any).lastLoginAt = now;
      user = await this.users.save(user as any) as any;
    }

    const userIdentity =
      identity ??
      (await this.identities.findOneBy({ userId: (user as any).id, providerId: (provider as any).id } as any));

    const claimsSnapshot = { ...decoded } as unknown as Record<string, unknown>;
    if (userIdentity) {
      (userIdentity as any).providerSubject = decoded.uid;
      (userIdentity as any).providerEmail = email;
      (userIdentity as any).claimsSnapshot = claimsSnapshot;
      (userIdentity as any).lastVerifiedAt = now;
      await this.identities.save(userIdentity as any);
    } else {
      await this.identities.save(this.identities.create({
        userId: (user as any).id,
        providerId: (provider as any).id,
        providerSubject: decoded.uid,
        providerEmail: email,
        claimsSnapshot,
        lastVerifiedAt: now,
      } as any) as any);
    }

    const pendingLink = await this.links.findOne({
      where: { email: email as any, statusCode: In(['requested', 'sent'] as any) } as any,
      order: { requestedAt: 'DESC' } as any,
    });
    if (pendingLink && !(pendingLink as any).consumedAt && new Date((pendingLink as any).expiresAt).getTime() > now.getTime()) {
      await this.links.update((pendingLink as any).id, { statusCode: 'consumed', consumedAt: now, userId: (user as any).id } as any);
    }

    const roles = await this.rbac.ensureDefaultRole((user as any).id);
    const permissions = await this.rbac.getEffectivePermissions((user as any).id);
    const expiresIn = this.config.get<string>('jwt.expiresIn') ?? '1h';
    const session = await this.createSession((user as any).id, ctx, expiresIn);
    const accessToken = await this.jwt.signAsync({ sub: (user as any).id, email: (user as any).email, roles, jti: (session as any).jti } as any);

    await this.audit.record({
      eventTypeCode: 'auth.login_succeeded',
      actorUserId: (user as any).id,
      subjectUserId: (user as any).id,
      magicLinkRequestId: (pendingLink as any)?.id ?? null,
      correlationId: (pendingLink as any)?.correlationId ?? randomUUID(),
      sourceIp: ctx.ip,
      userAgent: ctx.userAgent,
      succeeded: true,
      payload: { method: 'magic_link' },
    } as any);

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn,
      user: this.toAuthUser(user as any),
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
