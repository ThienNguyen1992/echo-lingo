import 'reflect-metadata';

import { createHash } from 'node:crypto';

import {
  ACCESS_TOKEN_AUDIENCE,
  ACCESS_TOKEN_ISSUER,
  AuthResponse,
  ErrorResponse,
} from '@echo-lingo/contracts';
import type { INestApplication, Type } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { jwtVerify } from 'jose';
import pino from 'pino';
import request from 'supertest';

import type { InMemoryStore } from './support/in-memory-repositories';
import { inMemoryRepositories } from './support/in-memory-repositories';
import { TEST_ENV, TEST_PUBLIC_KEY } from './support/test-env';

// T017 (User Story 1): register + sign in with email and password, through the real HTTP stack
// of user-svc (validation, error filter, logger). Repositories are in memory here; the Prisma
// adapters are checked against PostgreSQL in persistence.int-spec.ts.

const PASSWORD = 'mat-khau-bi-mat-123';
const logLines: string[] = [];

describe('POST /auth/register and /auth/login', () => {
  const savedEnv = { ...process.env };
  let app: INestApplication;
  let store: InMemoryStore;

  beforeAll(async () => {
    Object.assign(process.env, TEST_ENV);
    // Capture every JSON log line (the logger writes to pino.destination(1) by default).
    jest
      .spyOn(pino, 'destination')
      .mockReturnValue({ write: (line: string) => logLines.push(line) } as never);
    // Imported after the spy: the logger is created when AppModule is evaluated.
    const { AppModule } = jest.requireActual<{ AppModule: Type<unknown> }>('../src/app.module');
    const fakes = inMemoryRepositories();
    store = fakes.store;
    let builder = Test.createTestingModule({ imports: [AppModule] });
    for (const [token, fake] of fakes.providers)
      builder = builder.overrideProvider(token).useValue(fake);
    app = (await builder.compile()).createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
    process.env = { ...savedEnv };
    jest.restoreAllMocks();
  });

  const register = (body: object) => request(app.getHttpServer()).post('/auth/register').send(body);
  const login = (body: object) => request(app.getHttpServer()).post('/auth/login').send(body);
  const refreshCookieOf = (res: request.Response) =>
    ([] as string[]).concat(res.headers['set-cookie'] ?? []).find((c) => c.startsWith('el_rt='));

  it('registers a learner: 201, access token, Me, and the el_rt cookie', async () => {
    const res = await register({ email: '  An.Nguyen@Example.com ', password: PASSWORD }).expect(
      201,
    );
    const body = AuthResponse.parse(res.body);

    expect(body.user).toMatchObject({
      email: 'an.nguyen@example.com',
      emailVerified: false,
      hasPassword: true,
      linkedProviders: [],
      profile: {
        displayName: 'an.nguyen',
        cefrLevel: null,
        goals: [],
        saveRecordings: true,
        nativeLanguage: 'vi',
        onboardingCompleted: false,
      },
    });
    expect(res.headers['cache-control']).toBe('no-store');

    const { payload } = await jwtVerify(body.accessToken, TEST_PUBLIC_KEY, {
      issuer: ACCESS_TOKEN_ISSUER,
      audience: ACCESS_TOKEN_AUDIENCE,
    });
    expect(payload).toMatchObject({ sub: body.user.id, onb: false });
    expect((payload.exp ?? 0) - (payload.iat ?? 0)).toBe(900);

    const cookie = refreshCookieOf(res);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/SameSite=Lax/);
    expect(cookie).toMatch(/Path=\/api\/auth/);
    expect(cookie).toMatch(/Max-Age=604800/);
    expect(cookie).not.toMatch(/Secure/); // WEB_ORIGIN is http://localhost

    // Only an Argon2id hash and the SHA-256 of the refresh token are stored.
    const stored = store.users.get(body.user.id);
    expect(stored?.passwordHash).toMatch(/^\$argon2id\$/);
    const raw = decodeURIComponent(cookie?.split(';')[0]?.slice('el_rt='.length) ?? '');
    const sha = createHash('sha256').update(raw).digest('hex');
    expect([...store.tokens.values()].map((t) => t.tokenHash)).toContain(sha);
  });

  it('keeps an optional display name with diacritics and emoji', async () => {
    const res = await register({
      email: 'minh@example.com',
      password: PASSWORD,
      displayName: 'Trần Minh 🎧',
    }).expect(201);
    expect(AuthResponse.parse(res.body).user.profile.displayName).toBe('Trần Minh 🎧');
  });

  it.each(['an.nguyen@example.com', 'AN.NGUYEN@EXAMPLE.COM', '  an.nguyen@example.com  '])(
    'refuses a second account for %p: 409 EMAIL_TAKEN',
    async (email) => {
      const res = await register({ email, password: 'another-password' }).expect(409);
      expect(ErrorResponse.parse(res.body).code).toBe('EMAIL_TAKEN');
      expect(refreshCookieOf(res)).toBeUndefined();
    },
  );

  it('rejects a short password or a bad email: 400 VALIDATION_FAILED naming the field', async () => {
    const short = await register({ email: 'b@example.com', password: 'short7!' }).expect(400);
    const body = ErrorResponse.parse(short.body);
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(JSON.stringify(body.details)).toContain('"path":"password"');
    expect(JSON.stringify(short.body)).not.toContain('short7!');

    const bad = await register({ email: 'not-an-email', password: PASSWORD }).expect(400);
    expect(JSON.stringify(bad.body.details)).toContain('"path":"email"');
  });

  it('signs in with the right password (any case of the email): 200 + a new session', async () => {
    const before = store.tokens.size;
    const res = await login({ email: 'AN.NGUYEN@example.com', password: PASSWORD }).expect(200);
    const body = AuthResponse.parse(res.body);
    expect(body.user.email).toBe('an.nguyen@example.com');
    expect(refreshCookieOf(res)).toBeDefined();
    expect(store.tokens.size).toBe(before + 1);
    const families = new Set([...store.tokens.values()].map((t) => t.familyId));
    expect(families.size).toBe(store.tokens.size); // one family per sign-in
  });

  it('answers a wrong password, an unknown email and a Google-only account identically: 401', async () => {
    const googleOnly = await register({ email: 'g@example.com', password: PASSWORD }).expect(201);
    const googleUser = store.users.get(googleOnly.body.user.id);
    if (googleUser) store.users.set(googleUser.id, { ...googleUser, passwordHash: null });

    const answers = await Promise.all([
      login({ email: 'an.nguyen@example.com', password: 'wrong-password' }),
      login({ email: 'nobody@example.com', password: PASSWORD }),
      login({ email: 'g@example.com', password: PASSWORD }),
    ]);
    const shapes = answers.map((res) => {
      expect(res.status).toBe(401);
      expect(refreshCookieOf(res)).toBeUndefined();
      const { code, message, details } = ErrorResponse.parse(res.body);
      return { code, message, details };
    });
    expect(shapes[0]).toEqual({
      code: 'INVALID_CREDENTIALS',
      message: 'Email or password is incorrect',
    });
    expect(shapes[1]).toEqual(shapes[0]);
    expect(shapes[2]).toEqual(shapes[0]);
  });

  it('never puts a password or its hash in a response or in the logs', async () => {
    const res = await login({ email: 'an.nguyen@example.com', password: PASSWORD }).expect(200);
    const text = JSON.stringify(res.body);
    expect(text).not.toContain(PASSWORD);
    expect(text).not.toContain('argon2');
    expect(text).not.toMatch(/passwordHash/);

    const logs = logLines.join('');
    expect(logs).toContain('/auth/login'); // the capture works
    expect(logs).not.toContain(PASSWORD);
    expect(logs).not.toContain('wrong-password');
    expect(logs).not.toContain('$argon2id$');
    expect(logs).not.toContain('el_rt=');
  });
});
