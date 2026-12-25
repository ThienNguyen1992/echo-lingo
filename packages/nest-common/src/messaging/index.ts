// Separate entry point (`@echo-lingo/nest-common/messaging`): only services that publish or
// consume events load the RabbitMQ client.
export * from './messaging.module';
export * from './outbox-publisher';
export * from './outbox-relay';
export * from './outbox.repository';
export * from './processed-events';
