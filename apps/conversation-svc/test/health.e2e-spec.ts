import 'reflect-metadata';

import { ServiceHealth } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { AppModule } from '../src/app.module';

describe('conversation-svc GET /health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports the service as up', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    expect(ServiceHealth.parse(res.body)).toMatchObject({
      service: 'conversation-svc',
      status: 'up',
      version: '0.1.0',
    });
  });
});
