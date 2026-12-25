import { Module } from '@nestjs/common';
import type { MiddlewareConsumer, NestModule } from '@nestjs/common';
import cookieParser from 'cookie-parser';

import { AuthModule } from '../auth.module';

import { AccountLinkingService } from './account-linking.service';
import { ExternalIdentityProvider } from './external-identity-provider';
import { GoogleAuthController } from './google-auth.controller';
import { GoogleOidcProvider } from './google-oidc.provider';

/** User Story 6: sign in with Google (research R4, R5). */
@Module({
  imports: [AuthModule],
  controllers: [GoogleAuthController],
  providers: [
    AccountLinkingService,
    { provide: ExternalIdentityProvider, useClass: GoogleOidcProvider },
  ],
})
export class GoogleAuthModule implements NestModule {
  /** `el_oidc` is only sent to /api/auth/google. */
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(cookieParser()).forRoutes(GoogleAuthController);
  }
}
