// Separate entry point (`@echo-lingo/nest-common/messaging`): only services that publish or
// consume events load the RabbitMQ client.
export * from './messaging.module';
export * from './processed-events';
