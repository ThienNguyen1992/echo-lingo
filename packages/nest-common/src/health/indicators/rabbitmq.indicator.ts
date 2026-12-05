import { connect } from 'amqplib';

import { DEPENDENCY_TIMEOUT_MS, missingSetting } from '../health-indicator';
import type { HealthIndicator } from '../health-indicator';

/** RabbitMQ is up when an AMQP connection (TCP + login) opens; it is closed right away. */
export function rabbitmqIndicator(
  url: string | undefined,
  setting = 'RABBITMQ_URL',
): HealthIndicator {
  return {
    name: 'rabbitmq',
    async check() {
      if (!url) throw missingSetting(setting);
      const connection = await connect(url, { timeout: DEPENDENCY_TIMEOUT_MS });
      connection.on('error', () => undefined);
      await connection.close();
    },
  };
}
