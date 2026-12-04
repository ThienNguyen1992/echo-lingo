#!/usr/bin/env node
// T082 (US4, FR-010, SC-005): a container with a missing or invalid setting must stop at once
// with exit code 1 and name the setting. Needs the images built (docker compose build) and a .env.
//   npm run smoke:config
import { spawnSync } from 'node:child_process';

const CASES = [
  { service: 'user-svc', env: ['USER_DB_URL='], key: 'USER_DB_URL' },
  { service: 'api-gateway', env: ['GATEWAY_PORT=abc'], key: 'GATEWAY_PORT' },
  { service: 'conversation-svc', env: ['MINIO_ENDPOINT=not-a-url'], key: 'MINIO_ENDPOINT' },
  { service: 'pronunciation-svc', env: ['RABBITMQ_URL='], key: 'RABBITMQ_URL' },
];

let failed = 0;
for (const { service, env, key } of CASES) {
  const args = ['compose', '-f', 'compose.yml', 'run', '--rm', '--no-deps', '-T'];
  for (const pair of env) args.push('-e', pair);
  args.push(service);
  const started = Date.now();
  const run = spawnSync('docker', args, { encoding: 'utf8', timeout: 120_000 });
  const output = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  const ok = run.status === 1 && output.includes(key);
  if (!ok) failed++;
  console.log(
    `${ok ? '✓' : '✗'} ${service} with ${env.join(' ')} → exit ${run.status} in ${seconds} s` +
      (ok ? `, names ${key}` : `\n${output.trim().split('\n').slice(-5).join('\n')}`),
  );
}
if (failed) {
  console.error(`Config smoke test FAILED (${failed} case(s))`);
  process.exit(1);
}
console.log('Config smoke test passed: every bad setting stops its service with exit code 1.');
