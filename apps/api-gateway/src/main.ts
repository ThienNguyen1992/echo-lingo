import 'reflect-metadata';

import { bootstrapService } from '@echo-lingo/nest-common';

import { AppModule, DEFAULT_PORT } from './app.module';
import { configureApp } from './setup';

// No body parser: proxied request bodies must reach the services untouched.
void bootstrapService(AppModule, DEFAULT_PORT, {
  configure: configureApp,
  bodyParser: false,
  portKey: 'GATEWAY_PORT',
});
