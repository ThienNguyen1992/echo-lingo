import 'reflect-metadata';

import type { AddressInfo, Server } from 'node:net';
import { createServer } from 'node:net';

import { ServiceHealth } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { CommonModule } from '../src/common.module';
import { describeError, runIndicator } from '../src/health/health-indicator';
import type { HealthIndicator } from '../src/health/health-indicator';
import {
  minioIndicator,
  postgresIndicator,
  rabbitmqIndicator,
  redisIndicator,
} from '../src/health/indicators';

const fake = (name: HealthIndicator['name'], check: () => Promise<void>): HealthIndicator => ({
  name,
  check,
});

describe('runIndicator', () => {
  it('reports up with a latency', async () => {
    const result = await runIndicator(fake('redis', async () => undefined));
    expect(result).toEqual({ name: 'redis', status: 'up', latencyMs: expect.any(Number) });
  });

  it('reports down with a short error message', async () => {
    const error = Object.assign(new Error('connect ECONNREFUSED 10.0.0.5:5432'), {
      code: 'ECONNREFUSED',
    });
    const result = await runIndicator(fake('postgres', () => Promise.reject(error)));
    expect(result).toMatchObject({ name: 'postgres', status: 'down', error: 'ECONNREFUSED' });
  });

  it('reports down when the check is slower than the timeout', async () => {
    const result = await runIndicator(
      fake('minio', () => new Promise((resolve) => setTimeout(resolve, 1000))),
      50,
    );
    expect(result).toMatchObject({ status: 'down', error: 'timed out after 50 ms' });
  });
});

describe('describeError (DependencyCheck.error never contains secrets)', () => {
  it('masks credentials inside connection URLs', () => {
    const message = describeError(
      new Error('cannot reach amqp://echo:s3cret-pass@rabbitmq:5672 (closed)'),
    );
    expect(message).not.toContain('s3cret-pass');
    expect(message).toContain('amqp://***@rabbitmq:5672');
  });

  it('prefers the system error code of a nested cause', () => {
    const error = new TypeError('fetch failed', {
      cause: Object.assign(new Error('getaddrinfo ENOTFOUND minio'), { code: 'ENOTFOUND' }),
    });
    expect(describeError(error)).toBe('ENOTFOUND');
  });

  it('truncates long messages', () => {
    expect(describeError(new Error('x'.repeat(500))).length).toBeLessThanOrEqual(120);
  });
});

describe('dependency indicators against a server that drops every connection', () => {
  let server: Server;
  let port: number;

  beforeAll(async () => {
    server = createServer((socket) => socket.destroy());
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  const cases: [string, () => HealthIndicator][] = [
    // secretlint-disable-next-line -- fake password: the test checks it never reaches the logs
    ['postgres', () => postgresIndicator(`postgresql://u:top-secret@127.0.0.1:${port}/db`)],
    ['redis', () => redisIndicator(`redis://:top-secret@127.0.0.1:${port}`)],
    ['rabbitmq', () => rabbitmqIndicator(`amqp://u:top-secret@127.0.0.1:${port}`)],
    ['minio', () => minioIndicator(`http://127.0.0.1:${port}`)],
  ];

  it.each(cases)('%s is down and the error has no password', async (name, create) => {
    const indicator = create();
    try {
      const result = await runIndicator(indicator);
      expect(result).toMatchObject({ name, status: 'down' });
      expect(result.error).toEqual(expect.any(String));
      expect(result.error).not.toContain('top-secret');
    } finally {
      await indicator.close?.();
    }
  });

  it('names the missing setting when no URL is configured', async () => {
    const result = await runIndicator(postgresIndicator(undefined, 'USER_DB_URL'));
    expect(result).toMatchObject({ status: 'down', error: 'USER_DB_URL is not set' });
  });
});

describe('GET /health with indicators', () => {
  const start = async (indicators: HealthIndicator[]): Promise<INestApplication> => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        CommonModule.forRoot({
          service: 'user-svc',
          version: '1.0.0',
          healthIndicators: () => indicators,
        }),
      ],
    }).compile();
    const app = moduleRef.createNestApplication();
    await app.init();
    return app;
  };

  it('is up (200) and lists every check when all dependencies answer', async () => {
    const app = await start([
      fake('postgres', async () => undefined),
      fake('rabbitmq', async () => undefined),
    ]);
    const res = await request(app.getHttpServer()).get('/health').expect(200);
    const body = ServiceHealth.parse(res.body);
    expect(body.status).toBe('up');
    expect(body.checks.map((c) => [c.name, c.status])).toEqual([
      ['postgres', 'up'],
      ['rabbitmq', 'up'],
    ]);
    await app.close();
  });

  it('is down (503) when a required dependency is down', async () => {
    const app = await start([
      fake('postgres', async () => undefined),
      fake('rabbitmq', () => Promise.reject(new Error('ACCESS_REFUSED'))),
    ]);
    const res = await request(app.getHttpServer()).get('/health').expect(503);
    const body = ServiceHealth.parse(res.body);
    expect(body.status).toBe('down');
    expect(body.checks[1]).toMatchObject({
      name: 'rabbitmq',
      status: 'down',
      error: 'ACCESS_REFUSED',
    });
    await app.close();
  });
});
