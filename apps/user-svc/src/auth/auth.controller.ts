import { LoginRequest, RegisterRequest } from '@echo-lingo/contracts';
import type { AuthResponse } from '@echo-lingo/contracts';
import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Res } from '@nestjs/common';
import type { Response } from 'express';

import { ZodBodyPipe } from '../common/zod-body.pipe';
import type { UserConfig } from '../config/env.schema';

import { AuthService } from './auth.service';
import type { SignInResult } from './auth.service';
import { setRefreshCookie } from './refresh-cookie';

/** contracts/auth-api.md "Authentication" (the gateway forwards `/api/auth/*` as `/auth/*`). */
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    @Inject(APP_CONFIG) private readonly config: Pick<UserConfig, 'WEB_ORIGIN'>,
  ) {}

  @Post('register')
  @HttpCode(HttpStatus.CREATED)
  async register(
    @Body(new ZodBodyPipe(RegisterRequest)) body: RegisterRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(await this.auth.register(body), res);
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodBodyPipe(LoginRequest)) body: LoginRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.respond(await this.auth.login(body), res);
  }

  private respond(result: SignInResult, res: Response): AuthResponse {
    setRefreshCookie(res, result.refreshToken.token, this.config.WEB_ORIGIN);
    // Tokens must not be cached by any proxy or the browser.
    res.setHeader('Cache-Control', 'no-store');
    return result.body;
  }
}
