import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { createEnvelope, EVENT_TYPES, parseEvent, ROUTING_KEYS } from '../src/index.js';

// Shared with packages/py-common/tests/test_contract_fixtures.py (research R9): the same files
// must pass or fail in both languages.
const FIXTURES = join(import.meta.dirname, '..', 'fixtures', 'events');
const load = (file: string): unknown => JSON.parse(readFileSync(file, 'utf8'));
const jsonFiles = (dir: string) => readdirSync(dir).filter((name) => name.endsWith('.json'));

describe('valid event fixtures', () => {
  const files = jsonFiles(FIXTURES);

  it('cover every event type', () => {
    expect(files.map((f) => f.replace('.json', '')).sort()).toEqual([...EVENT_TYPES].sort());
  });

  it.each(files)('%s parses', (file) => {
    const event = parseEvent(load(join(FIXTURES, file)));
    expect(event.type).toBe(file.replace('.json', ''));
  });
});

describe('invalid event fixtures', () => {
  const dir = join(FIXTURES, 'invalid');
  it.each(jsonFiles(dir))('%s is rejected', (file) => {
    expect(() => parseEvent(load(join(dir, file)))).toThrow();
  });
});

describe('createEnvelope', () => {
  it('wraps a payload with a fresh id, version 1, the time and the request id', () => {
    const envelope = createEnvelope(
      ROUTING_KEYS.SESSION_ENDED,
      {
        userId: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
        sessionId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
        mode: 'free',
        durationSec: 600,
        turnCount: 18,
      },
      { requestId: 'demo-trace-0001' },
    );
    expect(parseEvent(envelope)).toEqual(envelope);
    expect(envelope).toMatchObject({
      type: 'session.ended',
      version: 1,
      requestId: 'demo-trace-0001',
    });
    expect(createEnvelope(envelope.type, envelope.payload).eventId).not.toBe(envelope.eventId);
  });

  it('refuses a payload that does not match its event type', () => {
    expect(() =>
      createEnvelope(ROUTING_KEYS.PRONUNCIATION_ASSESSED, { overall: 120 } as never),
    ).toThrow();
  });

  it('builds and validates session.review_items_ready envelopes (feature 011)', () => {
    const envelope = createEnvelope(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY, {
      userId: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
      sessionId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
      items: [
        {
          itemKey: '0123456789abcdef',
          kind: 'phrase',
          group: 'expression',
          prompt: 'sounds like a plan',
          answer: 'nghe hợp lý đấy',
        },
      ],
    });
    expect(parseEvent(envelope)).toEqual(envelope);
    expect(() =>
      createEnvelope(ROUTING_KEYS.SESSION_REVIEW_ITEMS_READY, {
        userId: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
        sessionId: '2b6f1f63-1e8a-4f5d-8c8e-6b0e4f1f2a77',
        items: [],
      }),
    ).toThrow();
  });
});
