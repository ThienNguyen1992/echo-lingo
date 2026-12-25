import 'reflect-metadata';

import { ErrorResponse } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';
import { BadRequestException, Controller, Get, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { z } from 'zod';

import { CommonModule } from '../src/common.module';
import { ApiException } from '../src/errors/api-exception';

@Controller('boom')
class BoomController {
  @Get('validation')
  validation(): never {
    throw new BadRequestException('email is required');
  }

  @Get('zod')
  zod(): never {
    z.object({ email: z.email() }).parse({ email: 'not-an-email' });
    throw new Error('unreachable');
  }

  @Get('not-found')
  notFound(): never {
    throw new NotFoundException('Topic not found');
  }

  @Get('upstream')
  upstream(): never {
    throw new ApiException(503, 'UPSTREAM_UNAVAILABLE', 'media-svc is unavailable');
  }

  @Get('unknown')
  unknown(): never {
    throw new Error('db password=hunter2 at /srv/app/secret.ts:42');
  }
}

describe('AllExceptionsFilter (data-model.md ErrorResponse)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [CommonModule.forRoot({ service: 'user-svc', logging: { level: 'fatal' } })],
      controllers: [BoomController],
    }).compile();
    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const get = (path: string) =>
    request(app.getHttpServer()).get(path).set('x-request-id', 'filter-test-0001');

  it.each([
    ['/boom/validation', 400, 'VALIDATION_FAILED'],
    ['/boom/zod', 400, 'VALIDATION_FAILED'],
    ['/boom/not-found', 404, 'NOT_FOUND'],
    ['/no/such/route', 404, 'NOT_FOUND'],
    ['/boom/upstream', 503, 'UPSTREAM_UNAVAILABLE'],
    ['/boom/unknown', 500, 'INTERNAL_ERROR'],
  ])('%s → %i %s', async (path, status, code) => {
    const res = await get(path).expect(status);
    const body = ErrorResponse.parse(res.body);
    expect(body.code).toBe(code);
    expect(body.requestId).toBe('filter-test-0001');
    expect(res.headers['x-request-id']).toBe('filter-test-0001');
  });

  it('lists the invalid fields of a zod error in details', async () => {
    const res = await get('/boom/zod').expect(400);
    expect(res.body.details).toEqual({
      issues: [expect.objectContaining({ path: 'email', message: expect.any(String) })],
    });
  });

  it('never leaks the message, stack or paths of an unexpected error', async () => {
    const res = await get('/boom/unknown').expect(500);
    expect(res.body.message).toBe('Internal server error');
    expect(JSON.stringify(res.body)).not.toMatch(/hunter2|secret\.ts|stack/);
  });

  it('keeps the message of an intended HTTP error', async () => {
    const res = await get('/boom/not-found').expect(404);
    expect(res.body.message).toBe('Topic not found');
  });
});
