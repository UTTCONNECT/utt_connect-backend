import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { RBAC_PERMISSIONS, RBAC_ROLES } from './constants/rbac.constants';
import { CurrentUser } from './decorators/current-user.decorator';
import { RequirePermissions } from './decorators/permissions.decorator';
import { Roles } from './decorators/roles.decorator';
import { AssignRolePermissionsDto } from './entities/dtos/assign-role-permissions.dto';
import { AssignUserRoleDto } from './entities/dtos/assign-user-role.dto';
import { CreatePermissionDto } from './entities/dtos/create-permission.dto';
import { CreateRoleDto } from './entities/dtos/create-role.dto';
import { QueryRbacDto } from './entities/dtos/query-rbac.dto';
import { UpdatePermissionDto } from './entities/dtos/update-permission.dto';
import { UpdateRoleDto } from './entities/dtos/update-role.dto';
import { PermissionsGuard } from './guards/permissions.guard';
import { RolesGuard } from './guards/roles.guard';
import type { RbacUser } from './interfaces/rbac-user.interface';
import { RbacService } from './rbac.service';

/**
 * API de administración del control de acceso basado en roles.
 * Todas las rutas requieren rol `admin` y el permiso `rbac:manage`.
 */
@Controller('rbac')
@UseGuards(RolesGuard, PermissionsGuard)
@Roles(RBAC_ROLES.ADMIN)
@RequirePermissions(RBAC_PERMISSIONS.RBAC_MANAGE)
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  // ---------------------------------------------------------------------------
  // Roles
  // ---------------------------------------------------------------------------

  @Get('roles')
  listRoles(@Query() query: QueryRbacDto) {
    return this.rbacService.listRoles(query);
  }

  @Post('roles')
  createRole(@Body() dto: CreateRoleDto) {
    return this.rbacService.createRole(dto);
  }

  @Get('roles/:id')
  getRole(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.getRole(id);
  }

  @Patch('roles/:id')
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
  ) {
    return this.rbacService.updateRole(id, dto);
  }

  @Delete('roles/:id')
  deleteRole(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.deleteRole(id);
  }

  @Get('roles/:id/users')
  getRoleUsers(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryRbacDto,
  ) {
    return this.rbacService.getRoleUsers(id, query);
  }

  // ---------------------------------------------------------------------------
  // Permisos por rol
  // ---------------------------------------------------------------------------

  @Get('roles/:id/permissions')
  getRolePermissions(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.getRolePermissions(id);
  }

  @Post('roles/:id/permissions')
  assignRolePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignRolePermissionsDto,
  ) {
    return this.rbacService.assignPermissionsToRole(id, dto);
  }

  @Delete('roles/:id/permissions/:permissionId')
  removeRolePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('permissionId', ParseUUIDPipe) permissionId: string,
  ) {
    return this.rbacService.removePermissionFromRole(id, permissionId);
  }

  // ---------------------------------------------------------------------------
  // Permisos
  // ---------------------------------------------------------------------------

  @Get('permissions')
  listPermissions(@Query() query: QueryRbacDto) {
    return this.rbacService.listPermissions(query);
  }

  @Post('permissions')
  createPermission(@Body() dto: CreatePermissionDto) {
    return this.rbacService.createPermission(dto);
  }

  @Get('permissions/:id')
  getPermission(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.getPermission(id);
  }

  @Patch('permissions/:id')
  updatePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePermissionDto,
  ) {
    return this.rbacService.updatePermission(id, dto);
  }

  @Delete('permissions/:id')
  deletePermission(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.deletePermission(id);
  }

  // ---------------------------------------------------------------------------
  // Roles por usuario
  // ---------------------------------------------------------------------------

  @Get('users/:userId/roles')
  getUserRoles(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.rbacService.getUserRoles(userId);
  }

  @Post('users/:userId/roles')
  assignUserRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: AssignUserRoleDto,
    @CurrentUser() currentUser?: RbacUser,
  ) {
    return this.rbacService.assignRoleToUser(
      userId,
      dto,
      currentUser?.id ?? null,
    );
  }

  @Delete('users/:userId/roles/:roleId')
  removeUserRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
  ) {
    return this.rbacService.removeRoleFromUser(userId, roleId);
  }

  @Get('users/:userId/access')
  getUserAccess(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.rbacService.getEffectiveAccess(userId);
  }
}
