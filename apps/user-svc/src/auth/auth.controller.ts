import {
  AUTH_ERROR_CODES,
  LoginRequest,
  REFRESH_COOKIE,
  RegisterRequest,
} from '@echo-lingo/contracts';
import type { AuthResponse } from '@echo-lingo/contracts';
import { APP_CONFIG, ApiException } from '@echo-lingo/nest-common';
import { Body, Controller, HttpCode, HttpStatus, Inject, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';

import { ZodBodyPipe } from '../common/zod-body.pipe';
import type { UserConfig } from '../config/env.schema';

import { AuthService } from './auth.service';
import type { SignInResult } from './auth.service';
import { clearRefreshCookie, setRefreshCookie } from './refresh-cookie';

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

  /** Rotates `el_rt` and returns a fresh access token (silent refresh of the web client). */
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    this.checkOrigin(req);
    try {
      return this.respond(await this.auth.refresh(refreshCookie(req)), res);
    } catch (error) {
      // A dead cookie is useless to the browser: drop it with the 401.
      clearRefreshCookie(res, this.config.WEB_ORIGIN);
      throw error;
    }
  }

  /** Ends this device's session; 204 also when the cookie is missing or already expired. */
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    this.checkOrigin(req);
    await this.auth.logout(refreshCookie(req));
    clearRefreshCookie(res, this.config.WEB_ORIGIN);
  }

  private respond(result: SignInResult, res: Response): AuthResponse {
    setRefreshCookie(res, result.refreshToken.token, this.config.WEB_ORIGIN);
    // Tokens must not be cached by any proxy or the browser.
    res.setHeader('Cache-Control', 'no-store');
    return result.body;
  }

  /**
   * CSRF defence on the cookie-authenticated routes, on top of SameSite=Lax (research R3): the
   * browser always sends `Origin` on a cross-origin POST, and it must be the web client.
   */
  private checkOrigin(req: Request): void {
    if (req.headers.origin !== this.config.WEB_ORIGIN) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        AUTH_ERROR_CODES.ORIGIN_NOT_ALLOWED,
        'This request must come from the EchoLingo web app',
      );
    }
  }
}

function refreshCookie(req: Request): string | undefined {
  const cookies = req.cookies as Record<string, string> | undefined;
  return cookies?.[REFRESH_COOKIE] || undefined;
}
