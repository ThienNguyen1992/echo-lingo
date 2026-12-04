import 'reflect-metadata';

import { Writable } from 'node:stream';

import type { INestApplication } from '@nestjs/common';
import { Controller, Get, Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Logger as PinoNestLogger } from 'nestjs-pino';
import request from 'supertest';

import { CommonModule } from '../src/common.module';

@Controller('hello')
class HelloController {
  private readonly logger = new Logger(HelloController.name);

  @Get()
  hello(): { ok: true } {
    this.logger.log('saying hello');
    return { ok: true };
  }
}

/** Collects every JSON line the logger writes. */
class Capture extends Writable {
  readonly lines: Record<string, unknown>[] = [];
  override _write(chunk: Buffer, _encoding: string, done: () => void): void {
    for (const line of chunk.toString().split('\n').filter(Boolean)) {
      this.lines.push(JSON.parse(line) as Record<string, unknown>);
    }
    done();
  }
}

describe('JSON logs (data-model.md LogRecord)', () => {
  let app: INestApplication;
  const capture = new Capture();

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        CommonModule.forRoot({
          service: 'media-svc',
          logging: { level: 'info', destination: capture },
        }),
      ],
      controllers: [HelloController],
    }).compile();
    app = moduleRef.createNestApplication({ bufferLogs: true });
    app.useLogger(app.get(PinoNestLogger));
    await app.init();

    await request(app.getHttpServer())
      .get('/hello')
      .set('x-request-id', 'log-test-0001')
      .set('authorization', 'Bearer secret-token')
      .set('cookie', 'el_rt=secret-cookie');
  });

  afterAll(async () => {
    await app.close();
  });

  const requestLines = () => capture.lines.filter((line) => line.requestId === 'log-test-0001');

  it('writes the required keys on every line', () => {
    expect(capture.lines.length).toBeGreaterThan(0);
    for (const line of capture.lines) {
      expect(line).toEqual(
        expect.objectContaining({
          time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
          level: expect.stringMatching(/^(trace|debug|info|warn|error|fatal)$/),
          service: 'media-svc',
          msg: expect.any(String),
        }),
      );
    }
  });

  it('tags the handler log and the request log with the request id', () => {
    const messages = requestLines().map((line) => line.msg);
    expect(messages).toEqual(expect.arrayContaining(['saying hello', 'request completed']));
  });

  it('redacts authorization and cookie headers', () => {
    const text = JSON.stringify(capture.lines);
    expect(text).not.toContain('secret-token');
    expect(text).not.toContain('secret-cookie');
  });

  it('does not log health checks without a request id (Docker healthcheck noise)', async () => {
    const before = capture.lines.length;
    await request(app.getHttpServer()).get('/health');
    expect(capture.lines.length).toBe(before);
  });
});
