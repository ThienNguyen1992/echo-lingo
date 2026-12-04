import { postgresIndicator, rabbitmqIndicator } from '@echo-lingo/nest-common';
import type { HealthIndicator } from '@echo-lingo/nest-common';

import type { UserConfig } from '../config/env.schema';

/** user-svc depends on its own database and on the event broker (plan: Service responsibilities). */
export function healthIndicators(config: UserConfig): HealthIndicator[] {
  return [postgresIndicator(config.USER_DB_URL), rabbitmqIndicator(config.RABBITMQ_URL)];
}
