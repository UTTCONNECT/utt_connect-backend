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
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { AssignDepartmentManagerDto } from './dto/assign-department-manager.dto';
import { CreateDepartmentDto } from './dto/create-department.dto';
import { QueryDepartmentsDto } from './dto/query-departments.dto';
import { UpdateDepartmentDto } from './dto/update-department.dto';
import { DepartmentsService } from './departments.service';

@Controller('departments')
export class DepartmentsController {
  constructor(private readonly departmentsService: DepartmentsService) {}

  @Public()
  @Get()
  findAll(@Query() query: QueryDepartmentsDto) {
    return this.departmentsService.findAll(query);
  }

  @Get('mine')
  @RequirePermissions('avisos.crear')
  findMine(@CurrentUser('sub') userId: string) {
    return this.departmentsService.findMine(userId);
  }

  @Public()
  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.departmentsService.findOne(id);
  }

  @Get(':id/managers')
  listManagers(@Param('id', ParseUUIDPipe) id: string) {
    return this.departmentsService.listManagers(id);
  }

  @Post()
  @RequirePermissions('departamentos.gestionar')
  create(
    @Body() dto: CreateDepartmentDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.departmentsService.create(dto, actorId);
  }

  @Patch(':id')
  @RequirePermissions('departamentos.gestionar')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateDepartmentDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.departmentsService.update(id, dto, actorId);
  }

  @Delete(':id')
  @RequirePermissions('departamentos.gestionar')
  @HttpCode(204)
  async remove(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser('sub') actorId: string,
  ) {
    await this.departmentsService.remove(id, actorId);
  }

  @Post(':id/managers')
  @RequirePermissions('departamentos.gestionar')
  assignManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignDepartmentManagerDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.departmentsService.assignManager(id, dto, actorId);
  }

  @Delete(':id/managers/:userId')
  @RequirePermissions('departamentos.gestionar')
  @HttpCode(204)
  async removeManager(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('userId', ParseUUIDPipe) userId: string,
    @CurrentUser('sub') actorId: string,
  ) {
    await this.departmentsService.removeManager(id, userId, actorId);
  }
}
