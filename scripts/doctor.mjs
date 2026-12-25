#!/usr/bin/env node
// Environment doctor (research R12, T036): run `npm run doctor` before the first
// `docker compose up`. Checks Docker is installed and running, Docker has >= 8 GB memory,
// the disk has >= 15 GB free and the public ports 3000/4000 are free.
// Exit code 1 only for blocking problems (Docker unavailable, port busy); low memory or disk
// is a warning because the stack may still start, just slowly or without room for models.
import { execFile } from 'node:child_process';
import { statfs } from 'node:fs/promises';
import net from 'node:net';
import { pathToFileURL } from 'node:url';
import { promisify } from 'node:util';

export const GiB = 1024 ** 3;
export const MIN_DOCKER_MEMORY_GB = 8;
export const MIN_FREE_DISK_GB = 15;
export const PUBLIC_PORTS = [3000, 4000];

const gb = (bytes) => `${(bytes / GiB).toFixed(1)} GB`;
const ok = (name, message, extra = {}) => ({ name, level: 'ok', message, ...extra });
const warn = (name, message) => ({ name, level: 'warn', message });
const fail = (name, message) => ({ name, level: 'fail', message });

/** @param {() => Promise<{ MemTotal: number }>} dockerInfo */
export async function checkDocker(dockerInfo) {
  try {
    const info = await dockerInfo();
    return ok('Docker', 'Docker is running', { memTotal: info.MemTotal });
  } catch (error) {
    if (error?.code === 'ENOENT') {
      return fail(
        'Docker',
        'Docker is not installed. Install Docker Desktop: https://docs.docker.com/get-docker/',
      );
    }
    return fail('Docker', 'Docker is installed but not running. Start Docker Desktop and retry.');
  }
}

export function checkDockerMemory(memTotalBytes) {
  if (memTotalBytes >= MIN_DOCKER_MEMORY_GB * GiB * 0.95) {
    return ok('Docker memory', `Docker has ${gb(memTotalBytes)} of memory`);
  }
  return warn(
    'Docker memory',
    `Docker has only ${gb(memTotalBytes)} of memory; at least ${MIN_DOCKER_MEMORY_GB} GB is ` +
      'recommended (Docker Desktop → Settings → Resources, or .wslconfig on WSL2).',
  );
}

export function checkDisk(freeBytes) {
  if (freeBytes >= MIN_FREE_DISK_GB * GiB) {
    return ok('Disk space', `${gb(freeBytes)} free`);
  }
  return warn(
    'Disk space',
    `Only ${gb(freeBytes)} free; at least ${MIN_FREE_DISK_GB} GB is needed for images and models.`,
  );
}

/** @param {(port: number) => Promise<boolean>} isPortFree */
export async function checkPort(port, isPortFree) {
  const name = `Port ${port}`;
  if (await isPortFree(port)) return ok(name, 'free');
  return fail(
    name,
    `Port ${port} is already in use by another program; stop it before starting EchoLingo.`,
  );
}

export async function runDoctor({ dockerInfo, freeDiskBytes, isPortFree }) {
  const results = [];
  const docker = await checkDocker(dockerInfo);
  results.push(docker);
  if (docker.level === 'ok') results.push(checkDockerMemory(docker.memTotal));
  results.push(checkDisk(await freeDiskBytes()));
  for (const port of PUBLIC_PORTS) results.push(await checkPort(port, isPortFree));
  return results;
}

// --- real system probes ------------------------------------------------------------------

const run = promisify(execFile);

async function dockerInfo() {
  const { stdout } = await run('docker', ['info', '--format', '{{json .}}'], { timeout: 15000 });
  return JSON.parse(stdout);
}

async function freeDiskBytes() {
  const stats = await statfs(process.cwd());
  return stats.bavail * stats.bsize;
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.once('error', () => resolve(false));
    server.once('listening', () => server.close(() => resolve(true)));
    server.listen(port);
  });
}

const ICONS = { ok: '✓', warn: '!', fail: '✗' };

async function main() {
  const results = await runDoctor({ dockerInfo, freeDiskBytes, isPortFree });
  for (const result of results) {
    const line = `  ${ICONS[result.level]} ${result.name}: ${result.message}`;
    if (result.level === 'ok') console.log(line);
    else console.error(line);
  }
  const failed = results.some((result) => result.level === 'fail');
  console.log(
    failed ? '\nFix the problems marked ✗ first.' : '\nReady: docker compose up -d --wait',
  );
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main();
}
