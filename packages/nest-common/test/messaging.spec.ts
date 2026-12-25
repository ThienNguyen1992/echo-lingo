import 'reflect-metadata';

import { createEnvelope, parseEvent, ROUTING_KEYS } from '@echo-lingo/contracts';
import type { EventEnvelope } from '@echo-lingo/contracts';
import type { AmqpConnection } from '@golevelup/nestjs-rabbitmq';
import { RABBIT_HANDLER } from '@golevelup/nestjs-rabbitmq';
import type { ClsService } from 'nestjs-cls';

import { EventPublisher, EventSubscriber } from '../src/messaging/messaging.module';
import { handleOnce, InMemoryProcessedEventStore } from '../src/messaging/processed-events';

const PAYLOAD = {
  userId: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
  sessionId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
  mode: 'free' as const,
  durationSec: 60,
  turnCount: 3,
};

function publisher(requestId?: string) {
  const publish = jest.fn().mockResolvedValue(true);
  const cls = {
    isActive: () => Boolean(requestId),
    getId: () => requestId,
  } as unknown as ClsService;
  return { publisher: new EventPublisher({ publish } as unknown as AmqpConnection, cls), publish };
}

describe('EventPublisher', () => {
  it('publishes a valid persistent envelope on english.events with the request id', async () => {
    const { publisher: events, publish } = publisher('pub-trace-0001');
    const envelope = await events.publish(ROUTING_KEYS.SESSION_ENDED, PAYLOAD);

    expect(publish).toHaveBeenCalledWith('english.events', 'session.ended', envelope, {
      messageId: envelope.eventId,
      type: 'session.ended',
      contentType: 'application/json',
      persistent: true,
      headers: { 'x-request-id': 'pub-trace-0001' },
    });
    expect(parseEvent(envelope)).toEqual(envelope);
    expect(envelope.requestId).toBe('pub-trace-0001');
  });

  it('refuses an invalid payload before sending anything', async () => {
    const { publisher: events, publish } = publisher();
    await expect(
      events.publish(ROUTING_KEYS.SESSION_ENDED, { ...PAYLOAD, turnCount: -1 }),
    ).rejects.toThrow();
    expect(publish).not.toHaveBeenCalled();
  });

  it('publishes a stored envelope as it is, keeping its eventId (outbox)', async () => {
    const stored = createEnvelope(ROUTING_KEYS.SESSION_ENDED, PAYLOAD, { requestId: 'end-0001' });
    const { publisher: events, publish } = publisher();
    await events.publishEnvelope(JSON.parse(JSON.stringify(stored)));

    expect(publish).toHaveBeenCalledWith('english.events', 'session.ended', stored, {
      messageId: stored.eventId,
      type: 'session.ended',
      contentType: 'application/json',
      persistent: true,
      headers: { 'x-request-id': 'end-0001' },
    });
    await expect(events.publishEnvelope({ ...stored, version: 0 })).rejects.toThrow();
    expect(publish).toHaveBeenCalledTimes(1);
  });
});

describe('@EventSubscriber', () => {
  class Consumer {
    received: EventEnvelope[] = [];

    @EventSubscriber({ type: ROUTING_KEYS.SESSION_ENDED, queue: 'test.session.ended' })
    handle(envelope: EventEnvelope): void {
      this.received.push(envelope);
    }
  }

  const handlerOf = (consumer: Consumer) =>
    consumer.handle as unknown as (message: unknown) => Promise<unknown>;

  it('registers a durable queue bound to the event with the dead-letter exchange', () => {
    const metadata = Reflect.getMetadata(RABBIT_HANDLER, Consumer.prototype.handle);
    expect(metadata).toMatchObject({
      exchange: 'english.events',
      routingKey: 'session.ended',
      queue: 'test.session.ended',
      queueOptions: {
        durable: true,
        arguments: { 'x-dead-letter-exchange': 'english.events.dlx' },
      },
    });
  });

  it('passes the validated envelope to the handler', async () => {
    const consumer = new Consumer();
    const { publisher: events } = publisher();
    const envelope = await events.publish(ROUTING_KEYS.SESSION_ENDED, PAYLOAD);
    await handlerOf(consumer).call(consumer, JSON.parse(JSON.stringify(envelope)));
    expect(consumer.received).toEqual([envelope]);
  });

  it('throws (→ dead-letter) on an invalid message or another event type', async () => {
    const consumer = new Consumer();
    await expect(handlerOf(consumer).call(consumer, { type: 'session.ended' })).rejects.toThrow();
    const { publisher: events } = publisher();
    const other = await events.publish(ROUTING_KEYS.PRONUNCIATION_ASSESSED, {
      userId: PAYLOAD.userId,
      category: 'th-sounds',
      overall: 80,
      accuracy: 80,
      fluency: 80,
      prosody: 80,
    });
    await expect(handlerOf(consumer).call(consumer, other)).rejects.toThrow(
      /Expected session.ended/,
    );
    expect(consumer.received).toEqual([]);
  });
});

describe('handleOnce (idempotent consumers)', () => {
  it('runs the handler once per eventId', async () => {
    const store = new InMemoryProcessedEventStore();
    const { publisher: events } = publisher();
    const envelope = await events.publish(ROUTING_KEYS.SESSION_ENDED, PAYLOAD);
    const handler = jest.fn();

    expect(await handleOnce(store, envelope, handler)).toBe('processed');
    expect(await handleOnce(store, envelope, handler)).toBe('duplicate');
    expect(handler).toHaveBeenCalledTimes(1);
  });
});
