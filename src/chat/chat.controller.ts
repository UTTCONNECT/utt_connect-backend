import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { ChatService } from './chat.service';
import { QueryMessagesDto } from './dto/query-messages.dto';
import { SendMessageDto } from './dto/send-message.dto';
import { StartConversationDto } from './dto/start-conversation.dto';

@Controller('chat')
export class ChatController {
  constructor(private readonly chatService: ChatService) {}

  @Get('conversations')
  listConversations(@CurrentUser('sub') userId: string) {
    return this.chatService.listForUser(userId);
  }

  @Post('conversations')
  startConversation(
    @CurrentUser('sub') userId: string,
    @Body() dto: StartConversationDto,
  ) {
    return this.chatService.startConversation(userId, dto);
  }

  @Get('conversations/:id/messages')
  listMessages(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryMessagesDto,
  ) {
    return this.chatService.listMessages(userId, id, query);
  }

  @Post('conversations/:id/messages')
  sendMessage(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SendMessageDto,
  ) {
    return this.chatService.sendMessage(userId, id, dto);
  }

  @Post('conversations/:id/read')
  @HttpCode(200)
  markRead(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.chatService.markRead(userId, id);
  }

  @Delete('conversations/:id')
  @HttpCode(204)
  async archive(
    @CurrentUser('sub') userId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.chatService.archive(userId, id);
  }
}
