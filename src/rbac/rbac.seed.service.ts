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
 * Siembra los roles y permisos base del sistema de forma idempotente.
 * Se ejecuta al arrancar la aplicación para garantizar que el RBAC
 * siempre cuente con su catálogo mínimo.
 */
@Injectable()
export class RbacSeedService implements OnApplicationBootstrap {
  private readonly logger = new Logger(RbacSeedService.name);

  constructor(private readonly dataSource: DataSource) {}

  async onApplicationBootstrap(): Promise<void> {
    const result = await this.seed();
    this.logger.log(
      `RBAC sembrado: ${result.rolesCreated} roles nuevos, ` +
        `${result.permissionsCreated} permisos nuevos, ` +
        `${result.assignmentsCreated} asignaciones nuevas`,
    );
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
        let permission = await permissionsRepo.findOne({
          where: { code: definition.code },
        });

        if (!permission) {
          permission = permissionsRepo.create({
            code: definition.code,
            description: definition.description,
          });
          permission = await permissionsRepo.save(permission);
          result.permissionsCreated += 1;
        } else if (permission.description !== definition.description) {
          permission.description = definition.description;
          permission = await permissionsRepo.save(permission);
          result.permissionsUpdated += 1;
        }

        permissionsByCode.set(definition.code, permission);
      }

      for (const definition of RBAC_ROLE_DEFINITIONS) {
        let role = await rolesRepo.findOne({
          where: { code: definition.code },
        });

        if (!role) {
          role = rolesRepo.create({
            code: definition.code,
            name: definition.name,
            description: definition.description,
            isSystem: true,
          });
          role = await rolesRepo.save(role);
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

          const existing = await rolePermissionsRepo.findOne({
            where: {
              roleId: role.id,
              permissionId: permission.id,
            },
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
