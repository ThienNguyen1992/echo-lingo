import 'reflect-metadata';

import { ServiceHealth } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { CommonModule } from '../src/common.module';
import { readBaseConfig } from '../src/config/base-config';

describe('GET /health', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        CommonModule.forRoot({ service: 'media-svc', defaultPort: 4003, version: '9.9.9' }),
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns a ServiceHealth report for the configured service', async () => {
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    const body = ServiceHealth.parse(res.body);
    expect(body).toMatchObject({
      service: 'media-svc',
      status: 'up',
      version: '9.9.9',
      checks: [],
    });
  });
});

describe('readBaseConfig', () => {
  it('uses the default port and info level when unset', () => {
    expect(readBaseConfig(4001, {})).toEqual({ port: 4001, logLevel: 'info' });
  });

  it('reads PORT and LOG_LEVEL', () => {
    expect(readBaseConfig(4001, { PORT: '5000', LOG_LEVEL: 'debug' })).toEqual({
      port: 5000,
      logLevel: 'debug',
    });
  });

  it('names the invalid key', () => {
    expect(() => readBaseConfig(4001, { PORT: 'abc' })).toThrow('PORT');
  });
});
