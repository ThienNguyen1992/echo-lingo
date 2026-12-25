import { describe, expect, it } from 'vitest';

import {
  CLIENT_EVENTS,
  CONVERSATION_ERROR_CODES,
  ClientPayloads,
  CreateSessionRequest,
  Message,
  SERVER_EVENTS,
  SESSION_PAGE_SIZE,
  ServerPayloads,
  SessionDetail,
  SessionPage,
  SessionPageQuery,
  TURN_TEXT_MAX,
  TurnRequest,
  TurnStreamEvent,
} from '../src/index.js';

// T008 (feature 003): conversation shapes shared by conversation-svc, the gateway and the web.

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const MESSAGE = {
  id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e12',
  seq: 2,
  author: 'partner',
  content: 'I went there too! What did you buy?',
  state: 'complete',
  createdAt: '2026-12-05T08:00:00.000Z',
} as const;
const SUMMARY = {
  id: SESSION_ID,
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-05T07:59:00.000Z',
  endedAt: null,
  durationSec: null,
  turnCount: 0,
} as const;

describe('TurnRequest (FR-003)', () => {
  it('trims, then accepts 1 to 1,000 characters', () => {
    expect(TurnRequest.parse({ text: '  hi  ' })).toEqual({ text: 'hi' });
    expect(TurnRequest.safeParse({ text: 'a'.repeat(TURN_TEXT_MAX) }).success).toBe(true);
  });

  it('refuses empty, blank and 1,001-character messages', () => {
    for (const text of ['', '   ', 'a'.repeat(TURN_TEXT_MAX + 1)]) {
      expect(TurnRequest.safeParse({ text }).success).toBe(false);
    }
  });
});

describe('CreateSessionRequest', () => {
  it('accepts a known mode only', () => {
    expect(CreateSessionRequest.parse({ mode: 'free' })).toEqual({ mode: 'free' });
    expect(CreateSessionRequest.safeParse({ mode: 'karaoke' }).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ mode: 'free', userId: SESSION_ID }).success).toBe(
      false,
    );
  });
});

describe('Message and sessions', () => {
  it('accepts the three message states and refuses others', () => {
    for (const state of ['complete', 'stopped', 'failed']) {
      expect(Message.safeParse({ ...MESSAGE, state }).success).toBe(true);
    }
    expect(Message.safeParse({ ...MESSAGE, state: 'streaming' }).success).toBe(false);
    expect(Message.safeParse({ ...MESSAGE, seq: 0 }).success).toBe(false);
  });

  it('describes a session with its messages and an optional opener error', () => {
    expect(SessionDetail.parse({ ...SUMMARY, messages: [MESSAGE] }).messages).toHaveLength(1);
    expect(
      SessionDetail.parse({ ...SUMMARY, messages: [], openerError: 'LLM_UNAVAILABLE' }).openerError,
    ).toBe('LLM_UNAVAILABLE');
  });

  it('pages History 20 at a time, from page 1', () => {
    expect(SESSION_PAGE_SIZE).toBe(20);
    expect(
      SessionPage.safeParse({ items: [SUMMARY], page: 1, pageSize: 20, total: 1 }).success,
    ).toBe(true);
    expect(SessionPage.safeParse({ items: [], page: 1, pageSize: 50, total: 0 }).success).toBe(
      false,
    );
    expect(SessionPageQuery.parse({})).toEqual({ page: 1 });
    expect(SessionPageQuery.parse({ page: '3' })).toEqual({ page: 3 });
    expect(SessionPageQuery.safeParse({ page: '0' }).success).toBe(false);
  });
});

describe('TurnStreamEvent', () => {
  it('types each SSE event by its name', () => {
    expect(TurnStreamEvent.parse({ event: 'delta', data: { text: 'I ' } }).event).toBe('delta');
    expect(
      TurnStreamEvent.parse({ event: 'done', data: { message: MESSAGE, turnCount: 1 } }).event,
    ).toBe('done');
    expect(
      TurnStreamEvent.safeParse({ event: 'error', data: { code: 'BOOM', message: 'x' } }).success,
    ).toBe(false);
  });
});

describe('socket payloads (SD-10, changed by feature 003)', () => {
  it('limits turn:text to TURN_TEXT_MAX characters', () => {
    const turnText = ClientPayloads[CLIENT_EVENTS.TURN_TEXT];
    expect(turnText.safeParse({ sessionId: SESSION_ID, text: 'hello' }).success).toBe(true);
    expect(
      turnText.safeParse({ sessionId: SESSION_ID, text: 'a'.repeat(TURN_TEXT_MAX + 1) }).success,
    ).toBe(false);
  });

  it('reply:done carries the stored message, or null when stopped before any text', () => {
    const done = ServerPayloads[SERVER_EVENTS.REPLY_DONE];
    expect(
      done.safeParse({ sessionId: SESSION_ID, message: MESSAGE, state: 'complete', turnCount: 1 })
        .success,
    ).toBe(true);
    expect(
      done.safeParse({ sessionId: SESSION_ID, message: null, state: 'stopped', turnCount: 0 })
        .success,
    ).toBe(true);
    expect(
      done.safeParse({ sessionId: SESSION_ID, message: null, state: 'failed', turnCount: 0 })
        .success,
    ).toBe(false);
  });

  it('turn:accepted and session:ended carry the stored data', () => {
    expect(
      ServerPayloads[SERVER_EVENTS.TURN_ACCEPTED].safeParse({ message: MESSAGE }).success,
    ).toBe(true);
    expect(
      ServerPayloads[SERVER_EVENTS.SESSION_ENDED].safeParse({
        sessionId: SESSION_ID,
        durationSec: 300,
        turnCount: 6,
      }).success,
    ).toBe(true);
  });

  it('includes NO_WEAKNESS in CONVERSATION_ERROR_CODES (feature 014)', () => {
    expect(CONVERSATION_ERROR_CODES.NO_WEAKNESS).toBe('NO_WEAKNESS');
  });
});
