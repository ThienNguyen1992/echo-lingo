import { createPrivateKey, createPublicKey } from 'node:crypto';
import type { KeyObject } from 'node:crypto';

import type { ComponentName } from '@echo-lingo/contracts';
import { z } from 'zod';

import { LOG_LEVELS } from './base-config';

/** DI token for the validated settings of the service (`z.infer` of its env schema + base keys). */
export const APP_CONFIG = Symbol('APP_CONFIG');

export type EnvSchema = z.ZodObject<z.ZodRawShape>;

const REQUIRED = 'is required but not set';
const PORT_MESSAGE = 'must be a port number (1-65535)';

/** Settings every Nest service reads (data-model.md ConfigSetting, contracts/routing-and-logging.md). */
export const baseEnvSchema = z.object({
  NODE_ENV: z
    .enum(['development', 'production', 'test'], {
      error: 'must be one of development, production, test',
    })
    .default('production'),
  LOG_LEVEL: z
    .enum(LOG_LEVELS, { error: `must be one of ${LOG_LEVELS.join(', ')}` })
    .default('info'),
  /** Set per container by compose.yml; each service has its own default port. */
  PORT: z.coerce
    .number({ error: PORT_MESSAGE })
    .int({ error: PORT_MESSAGE })
    .min(1, { error: PORT_MESSAGE })
    .max(65535, { error: PORT_MESSAGE })
    .optional(),
});
export type BaseEnv = z.infer<typeof baseEnvSchema>;
export type AppConfig<S extends EnvSchema = EnvSchema> = BaseEnv & z.infer<S>;

function withDefault<T extends z.ZodType>(schema: T, value: z.input<T> | undefined) {
  return value === undefined ? schema : schema.default(value as never);
}

/**
 * Building blocks for service env schemas, with messages that name the expected type but never
 * echo the value (it may be a secret). A key without `default` is required.
 */
export const env = {
  string: ({ default: value }: { default?: string } = {}) =>
    withDefault(z.string().min(1, { error: REQUIRED }), value),

  url: ({ protocols, default: value }: { protocols?: string[]; default?: string } = {}) => {
    const expected = protocols?.length
      ? `must be a URL starting with ${protocols.map((p) => `${p}://`).join(' or ')}`
      : 'must be a URL';
    const isValid = (text: string) => {
      try {
        const protocol = new URL(text).protocol.slice(0, -1);
        return !protocols?.length || protocols.includes(protocol);
      } catch {
        return false;
      }
    };
    return withDefault(z.string().refine(isValid, { error: expected }), value);
  },

  port: (value?: number) =>
    withDefault(
      z.coerce
        .number({ error: PORT_MESSAGE })
        .int({ error: PORT_MESSAGE })
        .min(1, { error: PORT_MESSAGE })
        .max(65535, { error: PORT_MESSAGE }),
      value,
    ),

  int: ({ min, max, default: value }: { min?: number; max?: number; default?: number } = {}) => {
    const range =
      min !== undefined && max !== undefined
        ? ` between ${min} and ${max}`
        : min !== undefined
          ? ` ≥ ${min}`
          : '';
    const message = `must be a whole number${range}`;
    let schema = z.coerce.number({ error: message }).int({ error: message });
    if (min !== undefined) schema = schema.min(min, { error: message });
    if (max !== undefined) schema = schema.max(max, { error: message });
    return withDefault(schema, value);
  },

  /**
   * An Ed25519 PEM key, parsed into a KeyObject at startup so a bad key stops the service
   * (FR-010) instead of failing the first request. `.env` files may keep the PEM on one line
   * with literal backslash-n. `hint` says how to make one; the value is never echoed (secret).
   */
  ed25519Key: ({ kind, hint }: { kind: 'private' | 'public'; hint: string }) => {
    const expected = `must be an Ed25519 ${kind === 'private' ? 'PKCS8 private' : 'SPKI public'} key in PEM form (${hint})`;
    return z.string({ error: `${REQUIRED} (${hint})` }).transform((text, ctx): KeyObject => {
      const pem = text.replace(/\\n/g, '\n');
      try {
        const key = kind === 'private' ? createPrivateKey(pem) : createPublicKey(pem);
        if (key.asymmetricKeyType === 'ed25519') return key;
      } catch {
        // fall through to the issue below
      }
      ctx.addIssue({ code: 'custom', message: expected });
      return z.NEVER;
    });
  },
};

export interface ConfigProblem {
  key: string;
  problem: string;
}

/** Thrown when settings are missing or invalid; names every failing key (FR-010). */
export class ConfigError extends Error {
  constructor(
    readonly service: ComponentName,
    readonly problems: ConfigProblem[],
  ) {
    super(
      `Invalid configuration for ${service} (see .env.example):\n` +
        problems.map((p) => `  ${p.key} ${p.problem}`).join('\n'),
    );
    this.name = 'ConfigError';
  }
}

/**
 * Validates the environment against base keys + the service schema. An empty string counts as
 * "not set": a required key fails (so `USER_DB_URL=` fails fast), an optional one gets its default.
 */
export function validateEnv<S extends EnvSchema>(
  service: ComponentName,
  schema: S,
  source: NodeJS.ProcessEnv = process.env,
): AppConfig<S> {
  const full = baseEnvSchema.extend(schema.shape);
  const keys = Object.keys(full.shape);
  const input = Object.fromEntries(keys.map((key) => [key, source[key] || undefined]));
  const result = full.safeParse(input);
  if (result.success) return result.data as AppConfig<S>;

  const problems = new Map<string, string>();
  for (const issue of result.error.issues) {
    const key = String(issue.path[0]);
    if (!problems.has(key)) problems.set(key, input[key] === undefined ? REQUIRED : issue.message);
  }
  throw new ConfigError(
    service,
    keys
      .filter((key) => problems.has(key))
      .map((key) => ({ key, problem: problems.get(key) ?? '' })),
  );
}

/** Prints one JSON log line (data-model.md LogRecord) naming the failing keys, then exits 1. */
export function exitOnConfigError(error: ConfigError): never {
  const line = {
    time: new Date().toISOString(),
    level: 'fatal',
    service: error.service,
    msg: error.message.replace(/:\n\s*/, ': ').replace(/\n\s*/g, ' · '),
    errors: error.problems,
  };
  process.stderr.write(`${JSON.stringify(line)}\n`);
  return process.exit(1);
}
