#!/usr/bin/env node
// Integration tests of user-svc and conversation-svc on their own databases, never on the ones the app uses:
// the tests leave accounts and sessions behind. `user_db_test` and `conversation_db_test` are made new on every
// run, in the PostgreSQL of `npm run infra:up` (port 5434), and stay after it so a failed test can be looked at.
//   npm run test:int
import { execFileSync, execSync, spawn } from 'node:child_process';
import { createRequire } from 'node:module';

const { Client } = createRequire(new URL('../apps/user-svc/package.json', import.meta.url))('pg');

const SERVICES = [
  { name: 'user-svc', role: 'user_svc', database: 'user_db_test', prefix: 'USER_DB' },
  {
    name: 'conversation-svc',
    role: 'conversation_svc',
    database: 'conversation_db_test',
    prefix: 'CONVERSATION_DB',
    extension: 'vector', // only a superuser can create it (ADR-0022)
  },
];

process.loadEnvFile('.env');

function urlOf(user, password, database) {
  const url = new URL(`postgresql://localhost:5434/${database}`);
  url.username = user;
  url.password = password ?? '';
  return url.href;
}

async function asAdmin(database, ...statements) {
  const client = new Client({
    connectionString: urlOf('postgres', process.env.POSTGRES_PASSWORD, database),
  });
  await client.connect();
  try {
    for (const sql of statements) await client.query(sql);
  } finally {
    await client.end();
  }
}

async function test({ name, role, database, prefix, extension }) {
  await asAdmin(
    'postgres',
    `DROP DATABASE IF EXISTS ${database} WITH (FORCE)`,
    `CREATE DATABASE ${database} OWNER ${role}`,
    `REVOKE ALL ON DATABASE ${database} FROM PUBLIC`,
  );
  if (extension) await asAdmin(database, `CREATE EXTENSION ${extension}`);
  const url = urlOf(role, process.env[`${prefix}_PASSWORD`], database);
  const env = { ...process.env, [`${prefix}_URL`]: url, [`${prefix}_TEST_URL`]: url };
  for (const script of ['db:migrate', 'test:int']) {
    execSync(`npm run ${script} --workspace=${name}`, { stdio: 'inherit', env });
  }
}

// WSL stops, and PostgreSQL with it, when no session is open: hold one (as `npm run dev:local` does).
const wsl =
  process.platform === 'win32' &&
  spawn('wsl', ['-d', process.env.WSL_DISTRO ?? 'Ubuntu', '-e', 'sleep', 'infinity'], {
    stdio: 'ignore',
  });
try {
  execFileSync(process.execPath, ['scripts/infra.mjs', 'up'], { stdio: 'inherit' });
  for (const service of SERVICES) await test(service);
} catch (error) {
  // A failed command has already printed why.
  if (error.status === undefined) console.error(error.message || error.code);
  process.exitCode = 1;
} finally {
  if (wsl) wsl.kill();
}
