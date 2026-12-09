import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/permissions.decorator';
import { QueryNotificationsDto } from './dto/query-notifications.dto';
import { RegisterDeviceTokenDto } from './dto/register-device-token.dto';
import {
  BroadcastNotificationDto,
  SendNotificationDto,
} from './dto/send-notification.dto';
import { NotificationsService } from './notifications.service';

@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  listMine(
    @CurrentUser('sub') userId: string,
    @Query() query: QueryNotificationsDto,
  ) {
    return this.notificationsService.listMine(userId, query);
  }

  @Get('unread-count')
  unreadCount(@CurrentUser('sub') userId: string) {
    return this.notificationsService.unreadCount(userId);
  }

  @Patch('read-all')
  markAllRead(@CurrentUser('sub') userId: string) {
    return this.notificationsService.markAllRead(userId);
  }

  @Patch(':id/read')
  markRead(@CurrentUser('sub') userId: string, @Param('id') id: string) {
    return this.notificationsService.markRead(userId, id);
  }

  @Post('device-tokens')
  registerDeviceToken(
    @CurrentUser('sub') userId: string,
    @Body() dto: RegisterDeviceTokenDto,
  ) {
    return this.notificationsService.registerDeviceToken(userId, dto);
  }

  @Delete('device-tokens/:token')
  @HttpCode(204)
  async unregisterDeviceToken(
    @CurrentUser('sub') userId: string,
    @Param('token') token: string,
  ) {
    await this.notificationsService.unregisterDeviceToken(userId, token);
  }

  @Post('send')
  @RequirePermissions('usuarios.gestionar')
  sendToUser(
    @Body() dto: SendNotificationDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.notificationsService.sendToUser(dto, actorId);
  }

  @Post('broadcast')
  @RequirePermissions('usuarios.gestionar')
  broadcast(
    @Body() dto: BroadcastNotificationDto,
    @CurrentUser('sub') actorId: string,
  ) {
    return this.notificationsService.broadcast(dto, actorId);
  }
}
