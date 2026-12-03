import 'reflect-metadata';

import { bootstrapService } from '@echo-lingo/nest-common';

import { AppModule, DEFAULT_PORT } from './app.module';
import { configureApp } from './setup';

void bootstrapService(AppModule, DEFAULT_PORT, configureApp);
