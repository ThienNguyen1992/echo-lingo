import { Module } from '@nestjs/common';

import { Argon2PasswordHasher } from './argon2-password-hasher';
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
    SessionService,
    TokenService,
    { provide: PasswordHasher, useClass: Argon2PasswordHasher },
  ],
  exports: [AuthService, TokenService, SessionService, PasswordHasher],
})
export class AuthModule {}
