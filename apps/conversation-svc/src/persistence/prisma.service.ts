import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable } from '@nestjs/common';
import type { OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';

import type { ConversationConfig } from '../config/env.schema';
import { PrismaClient } from '../generated/prisma/client';

/**
 * The one database client of conversation-svc (Singleton through Nest DI), talking to
 * `conversation_db` only (Principle I) through the `pg` driver adapter. It connects on the first
 * query, so the service still starts (and reports `postgres: down` on /health) without a database.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: Pick<ConversationConfig, 'CONVERSATION_DB_URL'>) {
    super({ adapter: new PrismaPg({ connectionString: config.CONVERSATION_DB_URL }) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
