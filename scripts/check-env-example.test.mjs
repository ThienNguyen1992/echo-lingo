// T081: every setting read by a service schema or by compose.yml is documented in .env.example,
// and .env.example lists nothing that no one reads. Run with `npm run test:scripts`.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, it } from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (file) => readFileSync(path.join(ROOT, file), 'utf8');

/** Set per container by compose.yml, not by the developer. */
const INTERNAL_KEYS = new Set(['PORT']);

function keysIn(text, pattern) {
  return new Set([...text.matchAll(pattern)].map((match) => match[1]));
}

function schemaKeys() {
  const keys = new Set();
  const files = [
    'packages/nest-common/src/config/env.ts',
    ...readdirSync(path.join(ROOT, 'apps'))
      .flatMap((app) => [
        `apps/${app}/src/config/env.schema.ts`,
        `apps/${app}/src/${app.replace(/-/g, '_')}/settings.py`,
      ])
      .filter((file) => {
        try {
          read(file);
          return true;
        } catch {
          return false;
        }
      }),
    'packages/py-common/src/py_common/settings.py',
  ];
  for (const file of files) {
    // TS object keys (`USER_DB_URL: env.url(...)`) and pydantic fields (`RABBITMQ_URL: AmqpDsn`).
    for (const key of keysIn(read(file), /^\s+([A-Z][A-Z0-9_]+):/gm)) keys.add(key);
  }
  return keys;
}

const exampleKeys = keysIn(read('.env.example'), /^([A-Z][A-Z0-9_]+)=/gm);
const composeKeys = keysIn(read('compose.yml'), /\$\{([A-Z][A-Z0-9_]+)/g);
const webKeys = keysIn(read('apps/web/src/lib/api-client.ts'), /process\.env\.([A-Z][A-Z0-9_]+)/g);

describe('.env.example', () => {
  const used = new Set([...schemaKeys(), ...composeKeys, ...webKeys]);
  for (const key of INTERNAL_KEYS) used.delete(key);

  it('documents every setting a schema, compose.yml or the web client reads', () => {
    const missing = [...used].filter((key) => !exampleKeys.has(key)).sort();
    assert.deepEqual(missing, [], `add to .env.example: ${missing.join(', ')}`);
  });

  it('lists only settings someone reads', () => {
    const stale = [...exampleKeys].filter((key) => !used.has(key)).sort();
    assert.deepEqual(stale, [], `not read anywhere: ${stale.join(', ')}`);
  });

  it('has a comment line above every setting', () => {
    const lines = read('.env.example').split(/\r?\n/);
    const undocumented = lines.flatMap((line, i) =>
      /^[A-Z][A-Z0-9_]+=/.test(line) &&
      !/^#/.test(lines[i - 1] ?? '') &&
      !/^[A-Z]/.test(lines[i - 1] ?? '')
        ? [line.split('=')[0]]
        : [],
    );
    assert.deepEqual(undocumented, []);
  });
});
