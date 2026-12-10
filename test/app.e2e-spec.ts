// Evita cargar firebase-admin/auth (jose es ESM) en el entorno CJS de Jest.
jest.mock('./../src/auth/firebase.service', () => ({
  FirebaseService: class FirebaseService {},
}));

import { INestApplication, ValidationPipe } from '@nestjs/common';
import { APP_GUARD, Reflector } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ThrottlerModule } from '@nestjs/throttler';
import request from 'supertest';
import { App } from 'supertest/types';
import { DataSource } from 'typeorm';
import { AppController } from './../src/app.controller';
import { AppService } from './../src/app.service';
import { AuthController } from './../src/auth/auth.controller';
import { AuthService } from './../src/auth/auth.service';
import { SessionsService } from './../src/auth/sessions.service';
import { JwtAuthGuard } from './../src/common/guards/jwt-auth.guard';
import { PermissionsGuard } from './../src/common/guards/permissions.guard';
import { HealthController } from './../src/health/health.controller';
import { MetricsController } from './../src/metrics/metrics.controller';
import { MetricsService } from './../src/metrics/metrics.service';
import { RbacService } from './../src/rbac/rbac.service';

describe('API (e2e)', () => {
  let app: INestApplication<App>;
  let authService: {
    requestMagicLink: jest.Mock;
    verify: jest.Mock;
    me: jest.Mock;
    logout: jest.Mock;
  };

  beforeEach(async () => {
    authService = {
      requestMagicLink: jest.fn().mockResolvedValue({
        correlationId: '00000000-0000-4000-8000-000000000000',
        expiresAt: new Date(Date.now() + 15 * 60_000),
      }),
      verify: jest.fn(),
      me: jest.fn(),
      logout: jest.fn(),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [
        JwtModule.register({ secret: 'test-secret-for-e2e' }),
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
      ],
      controllers: [AppController, HealthController, AuthController, MetricsController],
      providers: [
        AppService,
        Reflector,
        MetricsService,
        { provide: AuthService, useValue: authService },
        {
          provide: SessionsService,
          useValue: { isActive: jest.fn().mockResolvedValue(true) },
        },
        {
          provide: RbacService,
          useValue: { getEffectivePermissions: jest.fn() },
        },
        {
          provide: DataSource,
          useValue: { query: jest.fn().mockResolvedValue([{ ok: 1 }]) },
        },
        { provide: APP_GUARD, useClass: JwtAuthGuard },
        { provide: APP_GUARD, useClass: PermissionsGuard },
      ],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('GET / devuelve la información del API', async () => {
    const response = await request(app.getHttpServer()).get('/').expect(200);

    expect(response.body).toEqual({
      name: 'UTT Connect API',
      version: '1.0.0',
      status: 'running',
    });
  });

  it('GET /health verifica la base de datos', async () => {
    const response = await request(app.getHttpServer())
      .get('/health')
      .expect(200);

    expect(response.body).toEqual(
      expect.objectContaining({ status: 'ok', database: 'up' }),
    );
  });

  it('GET /metrics expone métricas de Prometheus', async () => {
    const response = await request(app.getHttpServer())
      .get('/metrics')
      .expect(200);

    expect(response.headers['content-type']).toContain('text/plain');
    expect(response.text).toContain('http_requests_total');
    expect(response.text).toContain('process_cpu_seconds_total');
  });

  it('GET /auth/me exige autenticación', async () => {
    await request(app.getHttpServer()).get('/auth/me').expect(401);
  });

  it('POST /auth/magic-link rechaza correos no institucionales', async () => {
    await request(app.getHttpServer())
      .post('/auth/magic-link')
      .send({ email: 'alguien@hotmail.com' })
      .expect(400);

    expect(authService.requestMagicLink).not.toHaveBeenCalled();
  });

  it('POST /auth/magic-link acepta correos @gmail.com', async () => {
    await request(app.getHttpServer())
      .post('/auth/magic-link')
      .send({ email: 'demo@gmail.com' })
      .expect(202);

    expect(authService.requestMagicLink).toHaveBeenCalledWith(
      { email: 'demo@gmail.com' },
      expect.anything(),
    );
  });

  it('POST /auth/magic-link rechaza campos no permitidos', async () => {
    await request(app.getHttpServer())
      .post('/auth/magic-link')
      .send({ email: 'alumno@utt.edu.mx', password: 'nope' })
      .expect(400);
  });

  it('POST /auth/magic-link responde 202 con un correo válido', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/magic-link')
      .send({ email: 'Alumno@UTT.edu.mx' })
      .expect(202);

    expect(authService.requestMagicLink).toHaveBeenCalledWith(
      { email: 'alumno@utt.edu.mx' },
      expect.anything(),
    );
    const body = response.body as { correlationId: string };
    expect(body.correlationId).toBe('00000000-0000-4000-8000-000000000000');
  });
});
