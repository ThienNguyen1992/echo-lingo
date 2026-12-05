import 'reflect-metadata';

import { Test } from '@nestjs/testing';
import { z } from 'zod';

import { CommonModule } from '../src/common.module';
import { APP_CONFIG, ConfigError, env, exitOnConfigError, validateEnv } from '../src/config/env';

const schema = z.object({
  USER_DB_URL: env.url({ protocols: ['postgres', 'postgresql'] }),
  RABBITMQ_URL: env.url({ protocols: ['amqp', 'amqps'] }),
  GATEWAY_PORT: env.port(4000),
  RATE_LIMIT_PER_MINUTE: env.int({ min: 1, default: 100 }),
  MINIO_BUCKET: env.string({ default: 'voice-recordings' }),
});

const valid = {
  // secretlint-disable-next-line -- fake password: the test checks it is never printed
  USER_DB_URL: 'postgresql://user_svc:secret-pw@postgres:5432/user_db',
  RABBITMQ_URL: 'amqp://echo:secret-pw@rabbitmq:5672',
};

describe('validateEnv (data-model.md ConfigSetting)', () => {
  it('applies defaults to optional keys and coerces numbers', () => {
    expect(validateEnv('user-svc', schema, valid)).toEqual(
      expect.objectContaining({
        ...valid,
        GATEWAY_PORT: 4000,
        RATE_LIMIT_PER_MINUTE: 100,
        MINIO_BUCKET: 'voice-recordings',
        LOG_LEVEL: 'info',
        NODE_ENV: 'production',
      }),
    );
  });

  it('names every missing and every invalid key in one error', () => {
    try {
      validateEnv('user-svc', schema, { GATEWAY_PORT: 'abc', RATE_LIMIT_PER_MINUTE: '0' });
      throw new Error('expected a ConfigError');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigError);
      const { problems } = error as ConfigError;
      expect(problems.map((p) => p.key)).toEqual([
        'USER_DB_URL',
        'RABBITMQ_URL',
        'GATEWAY_PORT',
        'RATE_LIMIT_PER_MINUTE',
      ]);
      expect(problems[0]?.problem).toBe('is required but not set');
      expect(problems[2]?.problem).toMatch(/port number/);
    }
  });

  it('treats an empty string as missing for a required key', () => {
    expect(() => validateEnv('user-svc', schema, { ...valid, USER_DB_URL: '' })).toThrow(
      /USER_DB_URL is required but not set/,
    );
  });

  it('treats an empty string as "use the default" for an optional key', () => {
    expect(validateEnv('user-svc', schema, { ...valid, GATEWAY_PORT: '' }).GATEWAY_PORT).toBe(4000);
  });

  it('rejects a URL with the wrong protocol', () => {
    expect(() =>
      validateEnv('user-svc', schema, { ...valid, RABBITMQ_URL: 'http://rabbitmq:5672' }),
    ).toThrow(/RABBITMQ_URL must be a URL starting with amqp:\/\/ or amqps:\/\//);
  });

  it('validates the shared keys too (LOG_LEVEL, NODE_ENV, PORT)', () => {
    expect(() =>
      validateEnv('user-svc', schema, { ...valid, LOG_LEVEL: 'loud', PORT: '70000' }),
    ).toThrow(/LOG_LEVEL.*\n.*PORT|PORT.*\n.*LOG_LEVEL/s);
  });

  it('never prints the value of a setting (it may be a secret)', () => {
    try {
      validateEnv('user-svc', schema, { ...valid, RABBITMQ_URL: 'not a url secret-pw' });
    } catch (error) {
      expect((error as Error).message).not.toContain('secret-pw');
    }
  });
});

describe('exitOnConfigError', () => {
  it('prints one JSON line naming the keys to stderr and exits with code 1', () => {
    const exit = jest.spyOn(process, 'exit').mockImplementation(() => undefined as never);
    const write = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const error = new ConfigError('user-svc', [
      { key: 'USER_DB_URL', problem: 'is required but not set' },
    ]);

    exitOnConfigError(error);

    expect(exit).toHaveBeenCalledWith(1);
    const line = JSON.parse(String(write.mock.calls[0]?.[0]));
    expect(line).toMatchObject({
      level: 'fatal',
      service: 'user-svc',
      msg: expect.stringContaining('USER_DB_URL'),
    });
    expect(line.errors).toEqual([{ key: 'USER_DB_URL', problem: 'is required but not set' }]);
    exit.mockRestore();
    write.mockRestore();
  });
});

describe('CommonModule with envSchema', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('fails to start when a required key is missing', async () => {
    Reflect.deleteProperty(process.env, 'USER_DB_URL');
    process.env.RABBITMQ_URL = valid.RABBITMQ_URL;
    await expect(
      Test.createTestingModule({
        imports: [CommonModule.forRoot({ service: 'user-svc', envSchema: schema })],
      }).compile(),
    ).rejects.toThrow(/USER_DB_URL/);
  });

  it('exposes the validated config as APP_CONFIG', async () => {
    Object.assign(process.env, valid);
    const moduleRef = await Test.createTestingModule({
      imports: [CommonModule.forRoot({ service: 'user-svc', envSchema: schema })],
    }).compile();
    expect(moduleRef.get(APP_CONFIG)).toMatchObject({ ...valid, GATEWAY_PORT: 4000 });
  });
});
