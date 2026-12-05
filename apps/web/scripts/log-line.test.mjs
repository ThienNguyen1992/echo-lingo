// T118: the web container's output is JSON (data-model.md LogRecord). `npm test --workspace=web`
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { toLogRecord } from './log-line.mjs';

const now = new Date('2026-12-04T10:00:00.000Z');

describe('toLogRecord', () => {
  it('wraps a Next.js line with time, level, service and msg, without colours', () => {
    assert.deepEqual(toLogRecord('\u001b[32m✓\u001b[39m Ready in 312ms', 'stdout', now), {
      time: '2026-12-04T10:00:00.000Z',
      level: 'info',
      service: 'web',
      msg: '✓ Ready in 312ms',
    });
  });

  it('maps stderr to error, or warn when the line says so', () => {
    assert.equal(toLogRecord('Error: boom', 'stderr', now).level, 'error');
    assert.equal(toLogRecord('⚠ Warning: slow', 'stderr', now).level, 'warn');
  });

  it('drops empty lines', () => {
    assert.equal(toLogRecord('   ', 'stdout', now), undefined);
  });
});
