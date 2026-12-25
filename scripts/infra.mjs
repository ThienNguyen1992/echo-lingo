#!/usr/bin/env node
// Redis, RabbitMQ, MinIO and PostgreSQL with pgvector in Docker for `npm run dev:local` (ADR-0001, compose.infra.yml).
// This PostgreSQL (port 5434) holds conversation_db, which needs pgvector (ADR-0022); user_db stays in the
// one installed on the machine (see `npm run db:migrate:local`).
//   npm run infra:up | infra:down | infra:ps
// On Windows the commands run in WSL (`wsl -d $WSL_DISTRO`, default Ubuntu) with Docker Engine,
// so Docker Desktop is not needed. Ports published inside WSL are reachable on Windows localhost.
import { spawnSync } from 'node:child_process';

const SERVICES = ['postgres', 'redis', 'rabbitmq', 'minio'];
const COMPOSE = ['compose', '--env-file', '.env', '-f', 'compose.yml', '-f', 'compose.infra.yml'];
const DISTRO = process.env.WSL_DISTRO ?? 'Ubuntu';

const steps = {
  up: [
    [...COMPOSE, 'up', '-d', '--wait', ...SERVICES],
    // One-shot: bucket + service account for the recordings (infra/minio/init.sh).
    [...COMPOSE, 'run', '--rm', 'minio-init'],
  ],
  down: [[...COMPOSE, 'stop', ...SERVICES]],
  ps: [[...COMPOSE, 'ps', ...SERVICES]],
};

const action = process.argv[2] ?? 'up';
if (!steps[action]) {
  console.error(`usage: node scripts/infra.mjs ${Object.keys(steps).join('|')}`);
  process.exit(2);
}

for (const args of steps[action]) {
  // wsl.exe starts in the current folder, translated to /mnt/c/…
  const [cmd, cmdArgs] =
    process.platform === 'win32'
      ? ['wsl', ['-d', DISTRO, '--', 'docker', ...args]]
      : ['docker', args];
  const res = spawnSync(cmd, cmdArgs, { stdio: 'inherit' });
  if (res.status !== 0) {
    if (process.platform === 'win32') {
      console.error(
        `\nDocker in WSL (${DISTRO}) failed. If it says "permission denied … docker.sock", run once in` +
          ` ${DISTRO}:  sudo usermod -aG docker $USER   then in PowerShell:  wsl --shutdown`,
      );
    }
    process.exit(res.status ?? 1);
  }
}
if (action === 'up') {
  console.log(
    'PostgreSQL :5434, Redis :6379, RabbitMQ :5672 (UI :15672), MinIO :9000 (console :9001) are ready.',
  );
}
