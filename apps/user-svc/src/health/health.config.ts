import { postgresIndicator, rabbitmqIndicator } from '@echo-lingo/nest-common';
import type { HealthIndicator } from '@echo-lingo/nest-common';

/** user-svc depends on its own database and on the event broker (plan: Service responsibilities). */
export function healthIndicators(env: NodeJS.ProcessEnv = process.env): HealthIndicator[] {
  return [
    postgresIndicator(env.USER_DB_URL, 'USER_DB_URL'),
    rabbitmqIndicator(env.RABBITMQ_URL, 'RABBITMQ_URL'),
  ];
}
