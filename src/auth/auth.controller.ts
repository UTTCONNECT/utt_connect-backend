import { Body, Controller, Get, HttpCode, Post, Req } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { getRequestContext } from '../common/utils/request-context.util';
import { AuthService } from './auth.service';
import { RequestMagicLinkDto } from './dto/request-magic-link.dto';
import { VerifyMagicLinkDto } from './dto/verify-magic-link.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('magic-link')
  @HttpCode(202)
  requestMagicLink(@Body() dto: RequestMagicLinkDto, @Req() request: Request) {
    return this.authService.requestMagicLink(dto, getRequestContext(request));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify')
  @HttpCode(200)
  verify(@Body() dto: VerifyMagicLinkDto, @Req() request: Request) {
    return this.authService.verify(dto, getRequestContext(request));
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('dev-login')
  @HttpCode(200)
  devLogin(@Body() body: { email: string; correlationId: string }, @Req() request: Request) {
    return this.authService.devLogin(body.email, body.correlationId, getRequestContext(request));
  }

  @Get('me')
  me(@CurrentUser('sub') userId: string) {
    return this.authService.me(userId);
  }

  @Post('logout')
  @HttpCode(204)
  async logout(
    @CurrentUser('sub') userId: string,
    @CurrentUser('jti') jti: string,
    @Req() request: Request,
  ): Promise<void> {
    await this.authService.logout(userId, jti, getRequestContext(request));
  }
}
