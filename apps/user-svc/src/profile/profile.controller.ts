import type { Me } from '@echo-lingo/contracts';
import { CurrentUserId } from '@echo-lingo/nest-common';
import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Patch,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { ACCESS_TOKEN_HEADER, setPasswordPipe, updateProfilePipe } from './profile.dto';
import type { SetPasswordRequest, UpdateProfileRequest } from './profile.dto';
import { ProfileService } from './profile.service';

/**
 * contracts/auth-api.md "Profile" (the gateway forwards `/api/users/*` as `/users/*`). No route
 * takes a learner id: it always comes from `x-user-id`, set by the gateway from the token.
 */
@Controller('users')
export class ProfileController {
  constructor(private readonly profiles: ProfileService) {}

  @Get('me')
  @Header('cache-control', 'no-store')
  getMe(@CurrentUserId() userId: string): Promise<Me> {
    return this.profiles.getMe(userId);
  }

  /** T044: partial update; a new access token comes in `x-access-token` when `onb` changes. */
  @Patch('me')
  @Header('cache-control', 'no-store')
  async updateMe(
    @CurrentUserId() userId: string,
    @Body(updateProfilePipe) body: UpdateProfileRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<Me> {
    const { me, accessToken } = await this.profiles.update(userId, body);
    if (accessToken) res.setHeader(ACCESS_TOKEN_HEADER, accessToken);
    return me;
  }

  /** T051 (FR-027): 204; the current session stays valid. */
  @Post('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  setPassword(
    @CurrentUserId() userId: string,
    @Body(setPasswordPipe) body: SetPasswordRequest,
  ): Promise<void> {
    return this.profiles.setPassword(userId, body);
  }
}
