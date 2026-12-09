import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { User } from '../users/entities/user.entity';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';
import { UserRole } from './entities/user-role.entity';
import { PermissionsGuard } from './guards/permissions.guard';
import { RolesGuard } from './guards/roles.guard';
import { RbacController } from './rbac.controller';
import { RbacSeedService } from './rbac.seed.service';
import { RbacService } from './rbac.service';

/**
 * Módulo de control de acceso basado en roles.
 *
 * Requiere que la aplicación tenga registrado un `TypeOrmModule.forRoot`.
 * Al importarse, siembra automáticamente los roles y permisos base.
 */
@Module({
  imports: [
    TypeOrmModule.forFeature([
      Role,
      Permission,
      RolePermission,
      UserRole,
      User,
    ]),
  ],
  controllers: [RbacController],
  providers: [RbacService, RbacSeedService, RolesGuard, PermissionsGuard],
  exports: [RbacService, RbacSeedService, RolesGuard, PermissionsGuard],
})
export class RbacModule {}
