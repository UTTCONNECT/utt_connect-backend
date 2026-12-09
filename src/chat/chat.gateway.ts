import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { SessionsService } from '../auth/sessions.service';
import { AuthenticatedUser } from '../common/interfaces/authenticated-user.interface';
import { ChatService } from './chat.service';
import { SendMessageDto } from './dto/send-message.dto';

interface ChatSocket extends Socket {
  data: {
    user?: AuthenticatedUser;
  };
}

@WebSocketGateway({
  namespace: 'chat',
  cors: { origin: true, credentials: true },
})
export class ChatGateway implements OnGatewayConnection {
  private readonly logger = new Logger(ChatGateway.name);

  @WebSocketServer()
  server: Server;

  constructor(
    private readonly jwtService: JwtService,
    private readonly chatService: ChatService,
    private readonly sessions: SessionsService,
  ) {}

  async handleConnection(socket: ChatSocket): Promise<void> {
    try {
      const header = socket.handshake.headers.authorization ?? '';
      const [type, bearerToken] = header.split(' ');
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        (type === 'Bearer' ? bearerToken : undefined);

      if (!token) {
        throw new Error('missing token');
      }

      const user = await this.jwtService.verifyAsync<AuthenticatedUser>(token);

      if (!user.jti || !(await this.sessions.isActive(user.jti, user.sub))) {
        throw new Error('inactive session');
      }

      socket.data.user = user;
      await socket.join(`user:${user.sub}`);
    } catch {
      socket.emit('chat:error', {
        message: 'Token inválido o expirado',
      });
      socket.disconnect(true);
    }
  }

  @SubscribeMessage('chat:join')
  async joinConversation(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: { conversationId?: string },
  ) {
    const user = this.requireUser(socket);
    if (!payload?.conversationId) {
      return { ok: false, error: 'conversationId es obligatorio' };
    }

    try {
      await this.chatService.assertMembership(user.sub, payload.conversationId);
      await socket.join(`conversation:${payload.conversationId}`);
      return { ok: true, conversationId: payload.conversationId };
    } catch (error) {
      return { ok: false, error: this.messageOf(error) };
    }
  }

  @SubscribeMessage('chat:message')
  async sendMessage(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody()
    payload: { conversationId?: string } & Partial<SendMessageDto>,
  ) {
    const user = this.requireUser(socket);
    if (!payload?.conversationId || !payload?.body) {
      return {
        ok: false,
        error: 'conversationId y body son obligatorios',
      };
    }

    try {
      const message = await this.chatService.sendMessage(
        user.sub,
        payload.conversationId,
        {
          body: payload.body,
          attachments: payload.attachments,
        },
      );

      this.server
        .to(`conversation:${payload.conversationId}`)
        .emit('chat:message', message);

      return { ok: true, message };
    } catch (error) {
      this.logger.warn(
        `No se pudo enviar el mensaje: ${this.messageOf(error)}`,
      );
      return { ok: false, error: this.messageOf(error) };
    }
  }

  @SubscribeMessage('chat:typing')
  async typing(
    @ConnectedSocket() socket: ChatSocket,
    @MessageBody() payload: { conversationId?: string },
  ) {
    const user = this.requireUser(socket);
    if (!payload?.conversationId) {
      return { ok: false };
    }

    try {
      await this.chatService.assertMembership(user.sub, payload.conversationId);
      socket.to(`conversation:${payload.conversationId}`).emit('chat:typing', {
        conversationId: payload.conversationId,
        userId: user.sub,
      });
      return { ok: true };
    } catch {
      return { ok: false };
    }
  }

  private requireUser(socket: ChatSocket): AuthenticatedUser {
    const user = socket.data.user;
    if (!user) {
      throw new Error('Socket no autenticado');
    }
    return user;
  }

  private messageOf(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
