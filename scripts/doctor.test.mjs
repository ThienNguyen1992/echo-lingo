// Unit tests for the environment doctor (T025). Run with `node --test scripts/*.test.mjs`.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { checkDisk, checkDocker, checkDockerMemory, checkPort, GiB, runDoctor } from './doctor.mjs';

const enoent = Object.assign(new Error('spawn docker ENOENT'), { code: 'ENOENT' });
const daemonDown = Object.assign(new Error('Command failed: docker info'), {
  code: 1,
  stderr: 'failed to connect to the docker API at npipe:////./pipe/dockerDesktopLinuxEngine',
});

describe('checkDocker', () => {
  it('reports Docker missing when the CLI is not installed', async () => {
    const result = await checkDocker(() => Promise.reject(enoent));
    assert.equal(result.level, 'fail');
    assert.match(result.message, /not installed/i);
    assert.match(result.message, /docs\.docker\.com/);
  });

  it('reports Docker not running when the daemon cannot be reached', async () => {
    const result = await checkDocker(() => Promise.reject(daemonDown));
    assert.equal(result.level, 'fail');
    assert.match(result.message, /not running/i);
  });

  it('passes and returns memory when Docker answers', async () => {
    const result = await checkDocker(() => Promise.resolve({ MemTotal: 16 * GiB }));
    assert.equal(result.level, 'ok');
    assert.equal(result.memTotal, 16 * GiB);
  });
});

describe('checkDockerMemory', () => {
  it('warns when Docker has less than 8 GB and says how much it has', () => {
    const result = checkDockerMemory(4 * GiB);
    assert.equal(result.level, 'warn');
    assert.match(result.message, /4\.0 GB/);
    assert.match(result.message, /8 GB/);
  });

  it('passes with 8 GB or more', () => {
    assert.equal(checkDockerMemory(8 * GiB).level, 'ok');
  });
});

describe('checkDisk', () => {
  it('warns when less than 15 GB is free', () => {
    const result = checkDisk(10 * GiB);
    assert.equal(result.level, 'warn');
    assert.match(result.message, /10\.0 GB/);
    assert.match(result.message, /15 GB/);
  });

  it('passes with enough free space', () => {
    assert.equal(checkDisk(100 * GiB).level, 'ok');
  });
});

describe('checkPort', () => {
  it('fails with the port number when the port is busy', async () => {
    const result = await checkPort(3000, () => Promise.resolve(false));
    assert.equal(result.level, 'fail');
    assert.match(result.message, /3000/);
    assert.match(result.message, /in use/i);
  });

  it('passes when the port is free', async () => {
    const result = await checkPort(4000, () => Promise.resolve(true));
    assert.equal(result.level, 'ok');
  });
});

describe('runDoctor', () => {
  it('skips the memory check and fails when Docker is missing', async () => {
    const results = await runDoctor({
      dockerInfo: () => Promise.reject(enoent),
      freeDiskBytes: () => Promise.resolve(100 * GiB),
      isPortFree: () => Promise.resolve(true),
    });
    assert.equal(results.find((r) => r.name === 'Docker').level, 'fail');
    assert.equal(
      results.find((r) => r.name === 'Docker memory'),
      undefined,
    );
  });

  it('checks Docker, memory, disk and both public ports', async () => {
    const results = await runDoctor({
      dockerInfo: () => Promise.resolve({ MemTotal: 12 * GiB }),
      freeDiskBytes: () => Promise.resolve(100 * GiB),
      isPortFree: () => Promise.resolve(true),
    });
    assert.deepEqual(
      results.map((r) => r.name),
      ['Docker', 'Docker memory', 'Disk space', 'Port 3000', 'Port 4000'],
    );
    assert.ok(results.every((r) => r.level === 'ok'));
  });
});
