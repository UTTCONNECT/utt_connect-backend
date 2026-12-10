import {
  ConflictException,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';

// firebase-admin/auth depende de jose (ESM) y no puede cargarse desde Jest
// en modo CommonJS. La unidad bajo prueba no necesita el SDK real.
jest.mock('./firebase.service', () => ({
  FirebaseService: class FirebaseService {},
}));

import { AuthService } from './auth.service';

describe('AuthService', () => {
  let service: AuthService;
  let users: {
    findOneBy: jest.Mock;
    findOne: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let identities: {
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let providers: {
    findOneBy: jest.Mock;
    create: jest.Mock;
    save: jest.Mock;
  };
  let links: {
    create: jest.Mock;
    save: jest.Mock;
    update: jest.Mock;
    findOne: jest.Mock;
  };
  let firebase: {
    generateSignInLink: jest.Mock;
    sendSignInEmail: jest.Mock;
    verifyIdToken: jest.Mock;
  };
  let mail: { sendMagicLink: jest.Mock; isConfigured: jest.Mock };
  let rbac: {
    ensureDefaultRole: jest.Mock;
    getEffectivePermissions: jest.Mock;
    getAuthorization: jest.Mock;
  };
  let audit: { record: jest.Mock };
  let jwt: { signAsync: jest.Mock };
  let sessions: { create: jest.Mock; revoke: jest.Mock };
  let configValues: Record<string, unknown>;
  let config: { get: jest.Mock };

  const context = { ip: '127.0.0.1', userAgent: 'jest' };

  beforeEach(() => {
    users = {
      findOneBy: jest.fn(),
      findOne: jest.fn().mockResolvedValue(null),
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
    };
    identities = {
      findOneBy: jest.fn().mockResolvedValue(null),
      create: jest.fn((value: unknown) => value),
      save: jest.fn().mockResolvedValue({}),
    };
    providers = {
      findOneBy: jest.fn().mockResolvedValue({
        id: 1,
        code: 'firebase',
      }),
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
    };
    links = {
      create: jest.fn((value: unknown) => value),
      save: jest.fn(),
      update: jest.fn().mockResolvedValue({}),
      findOne: jest.fn().mockResolvedValue(null),
    };
    firebase = {
      generateSignInLink: jest.fn(),
      sendSignInEmail: jest.fn(),
      verifyIdToken: jest.fn(),
    };
    mail = {
      sendMagicLink: jest.fn().mockResolvedValue(true),
      isConfigured: jest.fn().mockReturnValue(true),
    };
    rbac = {
      ensureDefaultRole: jest.fn().mockResolvedValue(['lector']),
      getEffectivePermissions: jest.fn().mockResolvedValue(['chat.iniciar']),
      getAuthorization: jest.fn().mockResolvedValue({
        roles: ['lector'],
        permissions: ['chat.iniciar'],
      }),
    };
    audit = { record: jest.fn().mockResolvedValue(undefined) };
    jwt = { signAsync: jest.fn().mockResolvedValue('jwt-token') };
    sessions = {
      create: jest.fn().mockResolvedValue({ id: 'session-1', jti: 'jti-1' }),
      revoke: jest.fn().mockResolvedValue(undefined),
    };
    configValues = {
      'app.magicLinkTtlMinutes': 15,
      'app.frontendUrl': 'http://localhost:4200',
      'jwt.expiresIn': '1h',
      nodeEnv: 'development',
    };
    config = {
      get: jest.fn((key: string) => configValues[key]),
    };

    service = new AuthService(
      users as never,
      identities as never,
      providers as never,
      links as never,
      firebase as never,
      mail as never,
      rbac as never,
      audit as never,
      jwt as never,
      config as never,
      sessions as never,
    );
  });

  it('solicita el enlace y devuelve devLink fuera de producción', async () => {
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    links.save.mockResolvedValueOnce({
      id: 'link-1',
      expiresAt,
    });
    mail.sendMagicLink.mockResolvedValueOnce(false);

    const result = await service.requestMagicLink(
      { email: 'alumno@utt.edu.mx' },
      context,
    );

    expect(result.devLink).toBeDefined();
    expect(result.correlationId).toEqual(expect.any(String));
    expect(links.update).toHaveBeenCalledWith(
      'link-1',
      expect.objectContaining({ statusCode: 'requested' }),
    );
  });

  it('no expone devLink en producción', async () => {
    configValues.nodeEnv = 'production';
    links.save.mockResolvedValueOnce({
      id: 'link-1',
      expiresAt: new Date(Date.now() + 15 * 60_000),
    });
    firebase.generateSignInLink.mockResolvedValueOnce(
      'https://dev-link.example',
    );
    firebase.sendSignInEmail.mockResolvedValueOnce(true);

    const result = await service.requestMagicLink(
      { email: 'alumno@utt.edu.mx' },
      context,
    );

    expect(result.devLink).toBeUndefined();
  });

  it('rechaza tokens de Firebase inválidos', async () => {
    firebase.verifyIdToken.mockRejectedValueOnce(new Error('invalid'));

    await expect(
      service.verify({ idToken: 'bad' }, context),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rechaza correos fuera de los dominios permitidos', async () => {
    firebase.verifyIdToken.mockResolvedValueOnce({
      email: 'alguien@hotmail.com',
      email_verified: true,
      uid: 'uid-1',
    });

    await expect(
      service.verify({ idToken: 'token' }, context),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('acepta correos del dominio @uttcampus.edu.mx', async () => {
    firebase.verifyIdToken.mockResolvedValueOnce({
      email: 'alumno@uttcampus.edu.mx',
      email_verified: true,
      uid: 'uid-campus',
    });
    users.findOneBy.mockResolvedValueOnce({
      id: 'user-2',
      email: 'alumno@uttcampus.edu.mx',
      displayName: 'Alumno',
      statusCode: 'active',
      emailVerifiedAt: new Date(),
      lastLoginAt: null,
    });
    users.save.mockImplementationOnce((value: unknown) => value);

    const result = await service.verify({ idToken: 'token' }, context);

    expect(result.accessToken).toBe('jwt-token');
    expect(result.user.email).toBe('alumno@uttcampus.edu.mx');
  });

  it('ignora ALLOWED_EMAIL_DOMAINS y solo acepta dominios institucionales permitidos', async () => {
    const original = process.env.ALLOWED_EMAIL_DOMAINS;
    process.env.ALLOWED_EMAIL_DOMAINS = 'hotmail.com';

    try {
      firebase.verifyIdToken.mockResolvedValueOnce({
        email: 'alumno@uttcampus.edu.mx',
        email_verified: true,
        uid: 'uid-campus',
      });
      users.findOneBy.mockResolvedValueOnce({
        id: 'user-2',
        email: 'alumno@uttcampus.edu.mx',
        displayName: 'Alumno',
        statusCode: 'active',
        emailVerifiedAt: new Date(),
        lastLoginAt: null,
      });
      users.save.mockImplementationOnce((value: unknown) => value);

      const result = await service.verify({ idToken: 'token' }, context);

      expect(result.user.email).toBe('alumno@uttcampus.edu.mx');
    } finally {
      if (original === undefined) {
        delete process.env.ALLOWED_EMAIL_DOMAINS;
      } else {
        process.env.ALLOWED_EMAIL_DOMAINS = original;
      }
    }
  });

  it('emite un JWT al verificar un correo institucional', async () => {
    firebase.verifyIdToken.mockResolvedValueOnce({
      email: 'alumno@utt.edu.mx',
      email_verified: true,
      uid: 'uid-1',
      name: 'Alumno',
    });
    const user = {
      id: 'user-1',
      email: 'alumno@utt.edu.mx',
      displayName: 'Alumno',
      statusCode: 'active',
      emailVerifiedAt: new Date(),
      lastLoginAt: null,
    };
    users.findOneBy.mockResolvedValueOnce(user);
    users.save.mockResolvedValueOnce(user);

    const result = await service.verify({ idToken: 'token' }, context);

    expect(result.accessToken).toBe('jwt-token');
    expect(result.roles).toEqual(['lector']);
    expect(result.permissions).toEqual(['chat.iniciar']);
    expect(jwt.signAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        sub: 'user-1',
        email: 'alumno@utt.edu.mx',
        jti: 'jti-1',
      }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ eventTypeCode: 'auth.login_succeeded' }),
    );
  });

  it('rechaza el tercer inicio de sesión activo sin expulsar las anteriores', async () => {
    firebase.verifyIdToken.mockResolvedValueOnce({
      email: 'alumno@utt.edu.mx',
      email_verified: true,
      uid: 'uid-1',
      name: 'Alumno',
    });
    const user = {
      id: 'user-1',
      email: 'alumno@utt.edu.mx',
      displayName: 'Alumno',
      statusCode: 'active',
      emailVerifiedAt: new Date(),
      lastLoginAt: null,
    };
    users.findOneBy.mockResolvedValueOnce(user);
    users.save.mockResolvedValueOnce(user);
    sessions.create.mockRejectedValueOnce(
      new ConflictException('Límite de 2 sesiones activas alcanzado.'),
    );

    await expect(
      service.verify({ idToken: 'token' }, context),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(jwt.signAsync).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        eventTypeCode: 'auth.login_failed',
        succeeded: false,
        payload: { reason: 'session_limit_reached' },
      }),
    );
  });

  it('revoca la sesión actual al cerrar sesión', async () => {
    await service.logout('user-1', 'jti-1', context);

    expect(sessions.revoke).toHaveBeenCalledWith('jti-1', 'logout');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ eventTypeCode: 'auth.logout' }),
    );
  });

  it('devuelve el perfil con autorización', async () => {
    users.findOneBy.mockResolvedValueOnce({
      id: 'user-1',
      email: 'alumno@utt.edu.mx',
      displayName: 'Alumno',
      statusCode: 'active',
      emailVerifiedAt: new Date(),
    });

    const result = await service.me('user-1');

    expect(result.roles).toEqual(['lector']);
    expect(result.user.email).toBe('alumno@utt.edu.mx');
  });
});
