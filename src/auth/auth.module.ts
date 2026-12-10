import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import type { JwtSignOptions } from '@nestjs/jwt';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { RbacModule } from '../rbac/rbac.module';
import { User } from '../users/entities/user.entity';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { IdentityProvider } from './entities/identity-provider.entity';
import { MagicLinkRequest } from './entities/magic-link-request.entity';
import { UserIdentity } from './entities/user-identity.entity';
import { UserSession } from './entities/user-session.entity';
import { FirebaseService } from './firebase.service';
import { MailService } from './mail.service';
import { SessionsService } from './sessions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      User,
      UserIdentity,
      IdentityProvider,
      MagicLinkRequest,
      UserSession,
    ]),
    AuditModule,
    RbacModule,
    JwtModule.registerAsync({
      global: true,
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('jwt.secret'),
        signOptions: {
          expiresIn: (config.get<string>('jwt.expiresIn') ??
            '1h') as JwtSignOptions['expiresIn'],
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, FirebaseService, MailService, SessionsService],
  exports: [AuthService, FirebaseService, SessionsService],
})
export class AuthModule {}
