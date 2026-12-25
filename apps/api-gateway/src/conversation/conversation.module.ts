import { APP_CONFIG } from '@echo-lingo/nest-common';
import { MessagingModule } from '@echo-lingo/nest-common/messaging';
import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/jwt-auth.guard';
import type { GatewayConfig } from '../config/env.schema';
import { RateLimitModule } from '../rate-limit/rate-limit.module';

import { ChatLimit } from './chat-limit';
import { ConversationGateway } from './conversation.gateway';
import { ReportReadyConsumer } from './report-ready.consumer';
import { TurnRelay } from './turn-relay';

/** The realtime part of the gateway (feature 003 + 010): socket auth, chat limit, turn relay, report push. */
@Module({
  imports: [
    AuthModule,
    RateLimitModule,
    MessagingModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: GatewayConfig) => ({ url: config.RABBITMQ_URL }),
    }),
  ],
  providers: [ConversationGateway, TurnRelay, ChatLimit, ReportReadyConsumer],
})
export class ConversationModule {}
