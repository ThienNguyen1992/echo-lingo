import 'reflect-metadata';

import { ROUTING_KEYS } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { connect } from 'amqplib';

import { CorrelationModule } from '../src/correlation/correlation.module';
import { EventPublisher, EventSubscriber, MessagingModule } from '../src/messaging';

/**
 * T093 — needs a real RabbitMQ provisioned by infra/rabbitmq (exchange english.events, DLX
 * english.events.dlx, queue english.events.dead). Skipped unless RABBITMQ_TEST_URL is set:
 *   $env:RABBITMQ_TEST_URL="amqp://echo:<password>@localhost:5672"; npm run test:int --workspace=@echo-lingo/nest-common
 * (publish 5672 temporarily, e.g. `docker compose run --service-ports` or an override file).
 */
const url = process.env.RABBITMQ_TEST_URL;
const QUEUE = 'nest-common.int-test.always-rejects';

@Injectable()
class RejectingConsumer {
  received = 0;

  @EventSubscriber({ type: ROUTING_KEYS.SESSION_ENDED, queue: QUEUE })
  handle(): void {
    this.received++;
    throw new Error('consumer failure on purpose');
  }
}

// Broker round trips: allow more than Jest's default 5 s per hook and test.
jest.setTimeout(60_000);

(url ? describe : describe.skip)(
  'messaging round trip (publish → reject → dead-letter queue)',
  () => {
    let app: INestApplication;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [
          // In a service CommonModule provides it: EventPublisher reads the request id from CLS.
          CorrelationModule,
          // Wait for the connection and the consumer's queue before publishing.
          MessagingModule.forRoot({ url: url ?? '', waitForConnection: true }),
        ],
        providers: [RejectingConsumer],
      }).compile();
      app = moduleRef.createNestApplication();
      await app.init();
    });

    afterAll(async () => {
      await app?.close();
    });

    it('ends a rejected event in english.events.dead with its envelope intact', async () => {
      const publisher = app.get(EventPublisher);
      const envelope = await publisher.publish(ROUTING_KEYS.SESSION_ENDED, {
        userId: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
        sessionId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
        mode: 'free',
        durationSec: 1,
        turnCount: 1,
      });

      const connection = await connect(url ?? '');
      const channel = await connection.createChannel();
      let dead: unknown;
      for (let attempt = 0; attempt < 150 && !dead; attempt++) {
        const message = await channel.get('english.events.dead', { noAck: false });
        if (message) {
          const body = JSON.parse(message.content.toString()) as { eventId?: string };
          if (body.eventId === envelope.eventId) dead = body;
          channel.ack(message);
        } else {
          await new Promise((resolve) => setTimeout(resolve, 100));
        }
      }
      await channel.deleteQueue(QUEUE);
      await connection.close();

      expect(app.get(RejectingConsumer).received).toBeGreaterThanOrEqual(1);
      expect(dead).toEqual(envelope);
    });
  },
);
