import 'reflect-metadata';

import { createServer } from 'node:net';

import type { INestApplication } from '@nestjs/common';
import { Module } from '@nestjs/common';
import request from 'supertest';
import { z } from 'zod';

import { bootstrapService } from '../src/bootstrap';
import { CommonModule } from '../src/common.module';
import { env } from '../src/config/env';

// portKey reads a validated setting, so the port key is part of the schema (like the gateway's).
const schema = z.object({ GREETING: env.string(), GATEWAY_PORT: env.port(4000) });

@Module({
  imports: [
    CommonModule.forRoot({ service: 'media-svc', envSchema: schema, logging: { level: 'fatal' } }),
  ],
})
class DemoModule {}

/** A port that is free right now (the OS picks it). */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const server = createServer();
    server.listen(0, () => {
      const { port } = server.address() as { port: number };
      server.close(() => resolve(port));
    });
  });
}

describe('bootstrapService', () => {
  const saved = { ...process.env };
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
    process.env = { ...saved };
    jest.restoreAllMocks();
  });

  it('exits with code 1 and one JSON line before Nest starts when a setting is missing', async () => {
    Reflect.deleteProperty(process.env, 'GREETING');
    const exit = jest.spyOn(process, 'exit').mockImplementation(((code: number) => {
      throw new Error(`exit ${code}`);
    }) as never);
    const write = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);

    await expect(bootstrapService(DemoModule, 4999)).rejects.toThrow('exit 1');

    expect(exit).toHaveBeenCalledWith(1);
    const line = JSON.parse(String(write.mock.calls[0]?.[0]));
    expect(line).toMatchObject({ level: 'fatal', service: 'media-svc' });
    expect(line.errors).toEqual([{ key: 'GREETING', problem: 'is required but not set' }]);
  });

  it('listens on the port from the setting named by portKey and runs configure', async () => {
    const port = await freePort();
    Object.assign(process.env, { GREETING: 'hello', GATEWAY_PORT: String(port) });
    const configure = jest.fn();

    app = await bootstrapService(DemoModule, 4999, { configure, portKey: 'GATEWAY_PORT' });

    expect(configure).toHaveBeenCalledWith(app);
    await request(`http://127.0.0.1:${port}`).get('/health').expect(200);
  });

  it('falls back to the default port when PORT is not set', async () => {
    const port = await freePort();
    Object.assign(process.env, { GREETING: 'hello' });
    Reflect.deleteProperty(process.env, 'PORT');

    app = await bootstrapService(DemoModule, port);

    await request(`http://127.0.0.1:${port}`).get('/health').expect(200);
  });
});
