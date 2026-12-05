import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/jwt-auth.guard';
import { RateLimitModule } from '../rate-limit/rate-limit.module';

import { ChatLimit } from './chat-limit';
import { ConversationGateway } from './conversation.gateway';
import { TurnRelay } from './turn-relay';

/** The realtime part of the gateway (feature 003): socket auth, chat limit, turn relay. */
@Module({
  imports: [AuthModule, RateLimitModule],
  providers: [ConversationGateway, TurnRelay, ChatLimit],
})
export class ConversationModule {}
