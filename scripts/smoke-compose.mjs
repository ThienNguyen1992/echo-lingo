#!/usr/bin/env node
// Compose smoke test (T024, US1, FR-002/FR-003).
// Run after `docker compose up -d --wait`:  npm run smoke:compose
//
// 1. Every container of compose.yml is healthy (one-shot init containers exited with code 0).
// 2. Docker publishes host ports only for public components (data-model.md Component.public:
//    web → 3000, api-gateway → 4000), and both answer from the host.
// 3. Internal ports are probed from the host too. A port that answers although Docker does not
//    publish it belongs to another program on this machine (e.g. a local PostgreSQL install):
//    reported as a warning, not as a failure of EchoLingo.
import { execFile } from 'node:child_process';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

const run = promisify(execFile);

/** Long-running containers that must report `healthy`. */
const HEALTHY_SERVICES = [
  'postgres',
  'redis',
  'rabbitmq',
  'minio',
  'api-gateway',
  'user-svc',
  'conversation-svc',
  'media-svc',
  'speech-svc',
  'pronunciation-svc',
  'web',
];
/** One-shot containers that must have exited successfully. */
const ONE_SHOT_SERVICES = ['minio-init', 'user-db-migrate', 'conversation-db-migrate'];

/** Host ports that must be open (Component.public = true): port → service. */
const PUBLIC_PORTS = { 3000: 'web', 4000: 'api-gateway' };
/** Host ports that must be closed (Component.public = false and infrastructure). */
const INTERNAL_PORTS = {
  4001: 'user-svc',
  4002: 'conversation-svc',
  4003: 'media-svc',
  8001: 'speech-svc',
  8002: 'pronunciation-svc',
  5432: 'postgres',
  6379: 'redis',
  5672: 'rabbitmq',
  15672: 'rabbitmq management',
  9000: 'minio',
  9001: 'minio console',
};

/** `docker compose ps --format json` prints one JSON object per line (or one array on old versions). */
export function parseComposePs(stdout) {
  const text = stdout.trim();
  if (!text) return [];
  if (text.startsWith('[')) return JSON.parse(text);
  return text.split(/\r?\n/).map((line) => JSON.parse(line));
}

export function checkContainers(rows) {
  const byService = new Map(rows.map((row) => [row.Service, row]));
  const failures = [];
  for (const service of HEALTHY_SERVICES) {
    const row = byService.get(service);
    if (!row) failures.push(`${service}: container not found`);
    else if (row.Health !== 'healthy') failures.push(`${service}: ${row.Health || row.State}`);
  }
  for (const service of ONE_SHOT_SERVICES) {
    const row = byService.get(service);
    if (!row) failures.push(`${service}: container not found`);
    else if (row.State !== 'exited' || row.ExitCode !== 0) {
      failures.push(`${service}: ${row.State} (exit code ${row.ExitCode})`);
    }
  }
  return failures;
}

/** FR-003: the authoritative check — what Docker actually publishes on the host. */
export function checkPublishedPorts(rows) {
  const failures = [];
  for (const row of rows) {
    for (const publisher of row.Publishers ?? []) {
      const port = publisher.PublishedPort;
      if (port > 0 && PUBLIC_PORTS[port] !== row.Service) {
        failures.push(`${row.Service}: publishes host port ${port}, only web/api-gateway may`);
      }
    }
  }
  return failures;
}

export function canConnect(port, host = '127.0.0.1', timeoutMs = 1500) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (open) => {
      socket.destroy();
      resolve(open);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

async function probePorts() {
  const failures = [];
  const warnings = [];
  for (const [port, name] of Object.entries(PUBLIC_PORTS)) {
    if (!(await canConnect(Number(port)))) failures.push(`${name}: port ${port} is not reachable`);
  }
  for (const [port, name] of Object.entries(INTERNAL_PORTS)) {
    if (await canConnect(Number(port))) {
      warnings.push(
        `port ${port} (${name}) answers on this machine but is not published by Docker`,
      );
    }
  }
  return { failures, warnings };
}

async function main() {
  const { stdout } = await run('docker', ['compose', 'ps', '--all', '--format', 'json']);
  const rows = parseComposePs(stdout);
  const probe = await probePorts();
  const failures = [...checkContainers(rows), ...checkPublishedPorts(rows), ...probe.failures];
  for (const warning of probe.warnings) console.warn(`  ! ${warning} — another program uses it`);
  if (failures.length > 0) {
    console.error('Compose smoke test FAILED:');
    for (const failure of failures) console.error(`  ✗ ${failure}`);
    process.exit(1);
  }
  console.log(
    `Compose smoke test passed: ${HEALTHY_SERVICES.length} containers healthy, ` +
      `${ONE_SHOT_SERVICES.length} init job done, only ports 3000 and 4000 published.`,
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(`Compose smoke test could not run: ${error.message}`);
    process.exit(1);
  });
}
