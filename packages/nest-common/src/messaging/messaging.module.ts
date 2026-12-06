import {
  createEnvelope,
  EVENTS_DLX,
  EVENTS_EXCHANGE,
  parseEvent,
  REQUEST_ID_HEADER,
} from '@echo-lingo/contracts';
import type { EventEnvelope, EventPayload, EventType } from '@echo-lingo/contracts';
import { AmqpConnection, RabbitMQModule, RabbitSubscribe } from '@golevelup/nestjs-rabbitmq';
import type { DynamicModule, InjectionToken } from '@nestjs/common';
import { Injectable, Logger, Module } from '@nestjs/common';
import type { Channel, ConsumeMessage } from 'amqplib';
import { ClsService } from 'nestjs-cls';

export interface MessagingOptions {
  /** `RABBITMQ_URL` of the service (validated by its env schema). */
  url: string;
  /**
   * Wait for the broker (and the consumers' queues) before the app finishes starting. Off for
   * services — /health reports the broker and the connection retries — on for tests.
   */
  waitForConnection?: boolean;
}

/**
 * Publishes events on `english.events` (SD-08): the payload is validated against its contract,
 * wrapped in an EventEnvelope with a new eventId and the current request id, and sent persistent.
 */
@Injectable()
export class EventPublisher {
  private readonly logger = new Logger(EventPublisher.name);

  constructor(
    private readonly amqp: AmqpConnection,
    private readonly cls: ClsService,
  ) {}

  async publish<T extends EventType>(type: T, payload: EventPayload<T>): Promise<EventEnvelope<T>> {
    const requestId = this.cls.isActive() ? this.cls.getId() : undefined;
    const envelope = createEnvelope(type, payload, { requestId });
    await this.publishEnvelope(envelope);
    return envelope;
  }

  /**
   * Publishes an envelope built earlier, e.g. a row of a Transactional Outbox: it keeps its
   * eventId, so consumers can drop a second delivery. It is validated against the contract first.
   */
  async publishEnvelope(data: unknown): Promise<EventEnvelope> {
    const envelope = parseEvent(data);
    const { type, eventId, requestId } = envelope;
    await this.amqp.publish(EVENTS_EXCHANGE, type, envelope, {
      messageId: eventId,
      type,
      contentType: 'application/json',
      persistent: true,
      headers: requestId ? { [REQUEST_ID_HEADER]: requestId } : {},
    });
    this.logger.log({ type, eventId }, 'event published');
    return envelope;
  }
}

export interface EventSubscriberOptions {
  type: EventType;
  /** One durable queue per consumer, e.g. `user-svc.session.ended`. */
  queue: string;
}

/** Rejected without requeue: RabbitMQ moves it to `english.events.dlx` → `english.events.dead`. */
function rejectToDeadLetter(channel: Channel, message: ConsumeMessage): void {
  channel.nack(message, false, false);
}

/**
 * Method decorator for event consumers. It declares the consumer's own durable queue with the
 * dead-letter exchange, validates every message with the shared contract and calls the method
 * with the typed envelope. A message that fails validation, or whose handler throws, is
 * dead-lettered instead of being retried forever. Handlers must be idempotent by `eventId`
 * (see `processed-events.ts`): delivery is at least once.
 */
export function EventSubscriber({ type, queue }: EventSubscriberOptions): MethodDecorator {
  return (target, key, descriptor: PropertyDescriptor) => {
    const handler = descriptor.value as (envelope: EventEnvelope, raw?: ConsumeMessage) => unknown;
    descriptor.value = async function (this: unknown, message: unknown, raw?: ConsumeMessage) {
      const envelope = parseEvent(message);
      if (envelope.type !== type) throw new Error(`Expected ${type}, received ${envelope.type}`);
      return handler.call(this, envelope, raw);
    };
    RabbitSubscribe({
      exchange: EVENTS_EXCHANGE,
      routingKey: type,
      queue,
      createQueueIfNotExists: true,
      queueOptions: { durable: true, arguments: { 'x-dead-letter-exchange': EVENTS_DLX } },
      errorHandler: rejectToDeadLetter,
    })(target, key, descriptor);
    return descriptor;
  };
}

/**
 * RabbitMQ for a service: connection (with reconnection) to the topology provisioned by
 * infra/rabbitmq — the exchange is checked, never redeclared — plus `EventPublisher`.
 * Consumers anywhere in the app are discovered through `@EventSubscriber`.
 */
@Module({})
export class MessagingModule {
  static forRoot(options: MessagingOptions): DynamicModule {
    return MessagingModule.build(RabbitMQModule.forRoot(rabbitConfig(options)));
  }

  /** Same, with the options from other providers, e.g. the validated settings (`APP_CONFIG`). */
  static forRootAsync({ inject = [], useFactory }: MessagingAsyncOptions): DynamicModule {
    return MessagingModule.build(
      RabbitMQModule.forRootAsync({
        inject,
        useFactory: async (...args: unknown[]) =>
          rabbitConfig(await useFactory(...(args as never[]))),
      }),
    );
  }

  private static build(rabbit: DynamicModule): DynamicModule {
    return {
      module: MessagingModule,
      global: true,
      imports: [rabbit],
      providers: [EventPublisher],
      exports: [EventPublisher, RabbitMQModule],
    };
  }
}

export interface MessagingAsyncOptions {
  inject?: InjectionToken[];
  useFactory: (...args: never[]) => MessagingOptions | Promise<MessagingOptions>;
}

function rabbitConfig({ url, waitForConnection = false }: MessagingOptions) {
  return {
    uri: url,
    exchanges: [{ name: EVENTS_EXCHANGE, type: 'topic', createExchangeIfNotExists: false }],
    // By default do not block startup on the broker: /health reports it, it reconnects.
    connectionInitOptions: { wait: waitForConnection, timeout: 15_000 },
  };
}
