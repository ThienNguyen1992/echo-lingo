import { randomUUID } from 'node:crypto';

import { SessionDetail, TurnStreamEvent, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { Message } from '@echo-lingo/contracts';
import request from 'supertest';

import { FakeLlmProvider } from '../../src/llm/fake-llm.provider';
import type { LlmRequest } from '../../src/llm/llm-provider';

import { baseUrlOf, parseSse, postTurn } from './sse';
import { createTestApp } from './test-app';
import type { TestApp } from './test-app';

/** What one turn sent, read back from its stream. */
export interface TurnResult {
  events: TurnStreamEvent[];
  names: string[];
  text: string;
  done: Message;
  videoCards: number;
}

/** What a photo turn answered: a stream (`events`), or a refusal before it opened (`json`). */
export interface UploadResult {
  status: number;
  json?: { code?: string };
  events: TurnStreamEvent[];
  text: string;
}

/**
 * A test app, a learner and helpers to run turns on the fake model for the video tests: `turn()`
 * returns what the stream held, and `requests` holds every request the model got (feature 006).
 */
export class VideoTurns {
  readonly userId = randomUUID();
  readonly requests: LlmRequest[] = [];
  t!: TestApp;
  baseUrl = '';
  private spy?: jest.SpyInstance;

  async start(env: Record<string, string> = {}): Promise<void> {
    this.t = await createTestApp(env);
    this.baseUrl = await baseUrlOf(this.t.app);
    const original = FakeLlmProvider.prototype.streamChat;
    const requests = this.requests;
    this.spy = jest.spyOn(FakeLlmProvider.prototype, 'streamChat').mockImplementation(function (
      this: FakeLlmProvider,
      req,
      signal,
    ) {
      requests.push(req);
      return original.call(this, req, signal);
    });
  }

  async stop(): Promise<void> {
    this.spy?.mockRestore();
    await this.t.close();
  }

  async session(body: object = { mode: 'free' }): Promise<string> {
    return (await this.open(body)).id;
  }

  /** Starts a conversation and returns what the learner's page gets back. */
  async open(body: object = { mode: 'free' }): Promise<SessionDetail> {
    const res = await request(this.t.app.getHttpServer())
      .post('/sessions')
      .set(USER_ID_HEADER, this.userId)
      .send(body)
      .expect(201);
    return SessionDetail.parse(res.body);
  }

  /** `extra` adds fields to the turn body, like `advanceStep: true` (feature 007). */
  async turn(sessionId: string, text: string, extra: object = {}): Promise<TurnResult> {
    const res = await postTurn(this.baseUrl, this.userId, sessionId, { text, ...extra });
    const events = parseSse(await res.text()).map((e) => TurnStreamEvent.parse(e));
    const names = events.map((e) => e.event);
    const text_ = events.flatMap((e) => (e.event === 'delta' ? [e.data.text] : [])).join('');
    const last = events.at(-1);
    if (last?.event !== 'done') throw new Error(`the turn ended with ${last?.event}`);
    const cards = events.flatMap((e) => (e.event === 'videos' ? e.data.cards : []));
    return { events, names, text: text_, done: last.data.message, videoCards: cards.length };
  }

  /**
   * A photo turn: `POST /sessions/:id/turns/image` as the gateway sends it (multipart). A stream is read
   * to its end; a refusal before it opens comes back as `json`.
   */
  async upload(
    sessionId: string,
    photo: Uint8Array,
    fields: { text?: string; voice?: boolean; mime?: string } = {},
    userId = this.userId,
  ): Promise<UploadResult> {
    const form = new FormData();
    form.append(
      'image',
      new Blob([Buffer.from(photo)], { type: fields.mime ?? 'image/jpeg' }),
      'photo',
    );
    if (fields.text !== undefined) form.append('text', fields.text);
    if (fields.voice !== undefined) form.append('voice', String(fields.voice));
    const res = await fetch(`${this.baseUrl}/sessions/${sessionId}/turns/image`, {
      method: 'POST',
      headers: { [USER_ID_HEADER]: userId },
      body: form,
    });
    const body = await res.text();
    if (!res.headers.get('content-type')?.includes('text/event-stream')) {
      return {
        status: res.status,
        json: JSON.parse(body) as { code?: string },
        events: [],
        text: '',
      };
    }
    const events = parseSse(body).map((e) => TurnStreamEvent.parse(e));
    const text = events.flatMap((e) => (e.event === 'delta' ? [e.data.text] : [])).join('');
    return { status: res.status, events, text };
  }

  /** A watched video: `POST /sessions/:id/video-follow-ups`, the stream read to its end. */
  async followUp(
    sessionId: string,
    body: unknown,
    userId = this.userId,
  ): Promise<{ status: number; json?: { code?: string }; events: TurnStreamEvent[] }> {
    const res = await fetch(`${this.baseUrl}/sessions/${sessionId}/video-follow-ups`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', [USER_ID_HEADER]: userId },
      body: JSON.stringify(body),
    });
    const text = await res.text();
    if (res.headers.get('content-type')?.includes('text/event-stream')) {
      const events = parseSse(text).map((e) => TurnStreamEvent.parse(e));
      return { status: res.status, events };
    }
    return { status: res.status, json: JSON.parse(text) as { code?: string }, events: [] };
  }

  /** The system instruction of the model's last reply request. */
  lastInstruction(): string {
    return this.requests.at(-1)?.systemInstruction ?? '';
  }
}
