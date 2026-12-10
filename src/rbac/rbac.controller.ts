import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { RBAC_PERMISSION_CODES } from './constants/rbac.constants';
import { QueryRbacDto } from './dto/query-rbac.dto';
import { SetRolePermissionsDto } from './dto/set-role-permissions.dto';
import { CreatePermissionDto } from './entities/dtos/create-permission.dto';
import { CreateRoleDto } from './entities/dtos/create-role.dto';
import { CreateUserRoleDto } from './entities/dtos/create-user-role.dto';
import { UpdatePermissionDto } from './entities/dtos/update-permission.dto';
import { UpdateRoleDto } from './entities/dtos/update-role.dto';
import { RbacService } from './rbac.service';

@Controller('rbac')
export class RbacController {
  constructor(private readonly rbacService: RbacService) {}

  @Get('roles')
  listRoles() {
    return this.rbacService.listRoles();
  }

  @Get('roles/search')
  searchRoles(@Query() query: QueryRbacDto) {
    return this.rbacService.searchRoles(query);
  }

  @Get('roles/:id')
  findRole(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.findRole(id);
  }

  @Post('roles')
  @RequirePermissions('usuarios.gestionar')
  createRole(@Body() dto: CreateRoleDto, @CurrentUser('sub') actorId: string) {
    return this.rbacService.createRole(dto, actorId);
  }

  @Patch('roles/:id')
  @RequirePermissions('usuarios.gestionar')
  updateRole(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateRoleDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.rbacService.updateRole(id, dto, actorId);
  }

  @Delete('roles/:id')
  @RequirePermissions('usuarios.gestionar')
  @HttpCode(204)
  async deleteRole(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') actorId: string,
  ) {
    await this.rbacService.deleteRole(id, actorId);
  }

  @Get('roles/:id/permissions')
  listRolePermissions(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.listRolePermissions(id);
  }

  @Get('roles/:id/users')
  @RequirePermissions(RBAC_PERMISSION_CODES.USERS_MANAGE)
  listRoleUsers(@Param('id', ParseUUIDPipe) id: string) {
    return this.rbacService.listRoleUsers(id);
  }

  @Put('roles/:id/permissions')
  @RequirePermissions('usuarios.gestionar')
  setRolePermissions(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetRolePermissionsDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.rbacService.setRolePermissions(id, dto.permissionIds, actorId);
  }

  @Get('permissions')
  listPermissions() {
    return this.rbacService.listPermissions();
  }

  @Get('permissions/search')
  searchPermissions(@Query() query: QueryRbacDto) {
    return this.rbacService.searchPermissions(query);
  }

  @Post('permissions')
  @RequirePermissions('usuarios.gestionar')
  createPermission(
    @Body() dto: CreatePermissionDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.rbacService.createPermission(dto, actorId);
  }

  @Patch('permissions/:id')
  @RequirePermissions('usuarios.gestionar')
  updatePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePermissionDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.rbacService.updatePermission(id, dto, actorId);
  }

  @Delete('permissions/:id')
  @RequirePermissions('usuarios.gestionar')
  @HttpCode(204)
  async deletePermission(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') actorId: string,
  ) {
    await this.rbacService.deletePermission(id, actorId);
  }

  @Get('users/:userId/roles')
  listUserRoles(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.rbacService.listUserRoles(userId);
  }

  @Post('users/:userId/roles')
  @RequirePermissions('usuarios.gestionar')
  assignRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Body() dto: CreateUserRoleDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.rbacService.assignRoleToUser({ ...dto, userId }, actorId);
  }

  @Delete('users/:userId/roles/:roleId')
  @RequirePermissions('usuarios.gestionar')
  @HttpCode(204)
  async revokeRole(
    @Param('userId', ParseUUIDPipe) userId: string,
    @Param('roleId', ParseUUIDPipe) roleId: string,
    @CurrentUser('sub') actorId: string,
  ) {
    await this.rbacService.revokeRoleFromUser(userId, roleId, actorId);
  }

  @Get('users/:userId/authorization')
  getAuthorization(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.rbacService.getAuthorization(userId);
  }

  @Get('users/:userId/access')
  getAccess(@Param('userId', ParseUUIDPipe) userId: string) {
    return this.rbacService.getAuthorization(userId);
  }
}
