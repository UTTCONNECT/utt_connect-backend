import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  DefaultValuePipe,
} from '@nestjs/common';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { AuditService } from './audit.service';
import { QueryAuditEventsDto } from './dto/query-audit-events.dto';
import { CreateAuditEventTypeDto } from './entities/dtos/create-audit-event-type.dto';
import { UpdateAuditEventTypeDto } from './entities/dtos/update-audit-event-type.dto';

@Controller('audit')
@RequirePermissions('auditoria.ver')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get('events')
  findEvents(@Query() query: QueryAuditEventsDto) {
    return this.auditService.findAll(query);
  }

  @Get('event-types')
  findTypes(
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(50), ParseIntPipe) limit: number,
  ) {
    return this.auditService.findTypes(page, limit);
  }

  @Post('event-types')
  async createType(@Body() dto: CreateAuditEventTypeDto) {
    const existing = await this.auditService.findType(dto.code);
    if (existing) {
      throw new ConflictException(`El tipo de evento ${dto.code} ya existe`);
    }
    return this.auditService.createType(dto);
  }

  @Patch('event-types/:code')
  async updateType(
    @Param('code') code: string,
    @Body() dto: UpdateAuditEventTypeDto,
  ) {
    const updated = await this.auditService.updateType(code, dto);
    if (!updated) {
      throw new NotFoundException(`No existe el tipo de evento ${code}`);
    }
    return updated;
  }

  @Delete('event-types/:code')
  async removeType(@Param('code') code: string) {
    const existing = await this.auditService.findType(code);
    if (!existing) {
      throw new NotFoundException(`No existe el tipo de evento ${code}`);
    }
    // El catálogo está referenciado por audit_events; solo se elimina si no
    // tiene eventos asociados. La FK de PostgreSQL es la última defensa.
    try {
      await this.auditService.removeType(code);
      return { deleted: true, code };
    } catch {
      throw new ConflictException(
        'No se puede eliminar un tipo de evento con registros de auditoría',
      );
    }
  }
}
