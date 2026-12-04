import { describe, expect, it } from 'vitest';

import { AggregatedHealth, ErrorResponse, RequestId, ServiceHealth } from '../src/index.js';

const health = {
  service: 'user-svc',
  status: 'up',
  version: '0.1.0',
  uptimeSec: 12,
  checks: [{ name: 'postgres', status: 'up', latencyMs: 3 }],
  timestamp: '2026-12-02T15:04:05.123Z',
};

describe('RequestId', () => {
  it.each(['demo-trace-0001', 'a1b2c3d4'])('accepts %s', (id) => {
    expect(RequestId.safeParse(id).success).toBe(true);
  });
  it.each(['short', 'bad id!', 'x'.repeat(65)])('rejects %s', (id) => {
    expect(RequestId.safeParse(id).success).toBe(false);
  });
});

describe('ServiceHealth', () => {
  it('accepts a valid report', () => {
    expect(ServiceHealth.parse(health)).toEqual(health);
  });
  it('rejects an unknown service and status', () => {
    expect(ServiceHealth.safeParse({ ...health, service: 'db' }).success).toBe(false);
    expect(ServiceHealth.safeParse({ ...health, status: 'ok' }).success).toBe(false);
  });
});

describe('AggregatedHealth', () => {
  it('caps durationMs at 5000', () => {
    const report = {
      status: 'healthy',
      components: [{ service: 'user-svc', status: 'up', details: health }],
      checkedAt: '2026-12-02T15:04:05.123Z',
      durationMs: 5001,
    };
    expect(AggregatedHealth.safeParse(report).success).toBe(false);
    expect(AggregatedHealth.safeParse({ ...report, durationMs: 42 }).success).toBe(true);
  });
});

describe('ErrorResponse', () => {
  const error = { code: 'NOT_FOUND', message: 'Not found', requestId: 'demo-trace-0001' };
  it('accepts the uniform shape', () => {
    expect(ErrorResponse.safeParse(error).success).toBe(true);
  });
  it('rejects extra fields such as a stack trace', () => {
    expect(ErrorResponse.safeParse({ ...error, stack: 'at x' }).success).toBe(false);
  });
});
