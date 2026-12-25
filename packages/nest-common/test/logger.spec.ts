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

  it('masks one-time secrets in the query (OAuth code and state), in url and query', async () => {
    await request(app.getHttpServer())
      .get('/hello?code=secret-code-123&state=secret-state-456&page=2')
      .set('x-request-id', 'log-test-0002');
    const line = capture.lines.find((l) => l.requestId === 'log-test-0002' && l.req) as {
      req: { url: string; query: Record<string, string> };
    };
    expect(JSON.stringify(line)).not.toMatch(/secret-code-123|secret-state-456/);
    expect(line.req.url).toBe('/hello?code=%5BRedacted%5D&state=%5BRedacted%5D&page=2');
    expect(line.req.query).toEqual({ code: '[Redacted]', state: '[Redacted]', page: '2' });
  });

  it('keeps a search text and the learner id out of the logs (feature 006, FR-029)', async () => {
    await request(app.getHttpServer())
      .get('/hello?q=how%20pho%20is%20made&level=B1')
      .set('x-request-id', 'log-test-0003')
      .set('x-user-id', 'learner-secret-id');
    const text = JSON.stringify(capture.lines);
    expect(text).not.toMatch(/pho|learner-secret-id/);
    const line = capture.lines.find((l) => l.requestId === 'log-test-0003' && l.req) as {
      req: { query: Record<string, string> };
    };
    expect(line.req.query).toEqual({ q: '[Redacted]', level: 'B1' });
  });

  it('keeps the saved address of a photo out of the logs (feature 007, FR-035)', async () => {
    await request(app.getHttpServer())
      .get('/hello?url=https%3A%2F%2Fimages.unsplash.com%2Fphoto-secret-1&page=2')
      .set('x-request-id', 'log-test-0004');
    const text = JSON.stringify(capture.lines);
    expect(text).not.toMatch(/photo-secret-1/);
    const line = capture.lines.find((l) => l.requestId === 'log-test-0004' && l.req) as {
      req: { query: Record<string, string> };
    };
    expect(line.req.query).toEqual({ url: '[Redacted]', page: '2' });
  });

  it('does not log health checks without a request id (Docker healthcheck noise)', async () => {
    const before = capture.lines.length;
    await request(app.getHttpServer()).get('/health');
    expect(capture.lines.length).toBe(before);
  });
});
