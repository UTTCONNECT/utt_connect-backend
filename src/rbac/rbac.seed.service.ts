import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';
import {
  RBAC_PERMISSION_DEFINITIONS,
  RBAC_ROLE_DEFINITIONS,
} from './constants/rbac.constants';
import { Permission } from './entities/permission.entity';
import { RolePermission } from './entities/role-permission.entity';
import { Role } from './entities/role.entity';

export interface RbacSeedResult {
  permissionsCreated: number;
  permissionsUpdated: number;
  rolesCreated: number;
  rolesUpdated: number;
  assignmentsCreated: number;
}

/**
 * Siembra idempotente del catálogo base de roles y permisos.
 *
 * Las migraciones SQL de `DOCUMENTATION` siguen siendo la fuente principal;
 * este servicio solo completa lo que falte y nunca falla el arranque si la
 * base de datos aún no está disponible.
 */
@Injectable()
export class RbacSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RbacSeedService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const result = await this.seed();
      this.logger.log(
        `RBAC sembrado: ${result.rolesCreated} roles nuevos, ` +
          `${result.permissionsCreated} permisos nuevos, ` +
          `${result.assignmentsCreated} asignaciones nuevas`,
      );
    } catch (error) {
      this.logger.warn(
        'No se pudo sembrar el catálogo RBAC; se reintentará en el próximo arranque: ' +
          (error instanceof Error ? error.message : String(error)),
      );
    }
  }

  async seed(): Promise<RbacSeedResult> {
    return this.dataSource.transaction(async (manager) => {
      const permissionsRepo = manager.getRepository(Permission);
      const rolesRepo = manager.getRepository(Role);
      const rolePermissionsRepo = manager.getRepository(RolePermission);

      const result: RbacSeedResult = {
        permissionsCreated: 0,
        permissionsUpdated: 0,
        rolesCreated: 0,
        rolesUpdated: 0,
        assignmentsCreated: 0,
      };

      const permissionsByCode = new Map<string, Permission>();

      for (const definition of RBAC_PERMISSION_DEFINITIONS) {
        let permission = await permissionsRepo.findOneBy({
          code: definition.code,
        });

        if (!permission) {
          permission = await permissionsRepo.save(
            permissionsRepo.create({
              code: definition.code,
              description: definition.description,
            }),
          );
          result.permissionsCreated += 1;
        } else if (permission.description !== definition.description) {
          permission.description = definition.description;
          permission = await permissionsRepo.save(permission);
          result.permissionsUpdated += 1;
        }

        permissionsByCode.set(definition.code, permission);
      }

      for (const definition of RBAC_ROLE_DEFINITIONS) {
        let role = await rolesRepo.findOneBy({ code: definition.code });

        if (!role) {
          role = await rolesRepo.save(
            rolesRepo.create({
              code: definition.code,
              name: definition.name,
              description: definition.description,
              isSystem: true,
            }),
          );
          result.rolesCreated += 1;
        } else if (
          !role.isSystem ||
          role.name !== definition.name ||
          role.description !== definition.description
        ) {
          role.isSystem = true;
          role.name = definition.name;
          role.description = definition.description;
          role = await rolesRepo.save(role);
          result.rolesUpdated += 1;
        }

        for (const permissionCode of definition.permissions) {
          const permission = permissionsByCode.get(permissionCode);

          if (!permission) {
            continue;
          }

          const existing = await rolePermissionsRepo.findOneBy({
            roleId: role.id,
            permissionId: permission.id,
          });

          if (!existing) {
            await rolePermissionsRepo.insert({
              roleId: role.id,
              permissionId: permission.id,
            });
            result.assignmentsCreated += 1;
          }
        }
      }

      return result;
    });
  }
}
