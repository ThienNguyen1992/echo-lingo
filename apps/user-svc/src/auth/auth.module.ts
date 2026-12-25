import { Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import cookieParser from 'cookie-parser';

import { Argon2PasswordHasher } from './argon2-password-hasher';
import { AuthAudit } from './auth-audit';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
import { SessionService } from './session.service';
import { TokenService } from './token.service';

/** Sign-up, sign-in and sessions. Repositories come from the global PersistenceModule. */
@Module({
  controllers: [AuthController],
  providers: [
    AuthService,
    AuthAudit,
    SessionService,
    TokenService,
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
  ],
  exports: [AuthService, AuthAudit, TokenService, SessionService, PasswordHasher],
})
export class AuthModule implements NestModule {
  /** `el_rt` is only read by the auth routes (its cookie path is /api/auth). */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes(AuthController);
  }
}
