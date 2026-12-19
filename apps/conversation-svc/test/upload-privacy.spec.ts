import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import request from 'supertest';

import { InMemoryPictureMemory } from '../src/images/in-memory-picture.memory';
import { PictureMemory } from '../src/images/picture-memory';

import { VideoTurns } from './support/video-turns';

// T055 (feature 007, US4, SD-15): a photo the learner adds is kept in the memory of the conversation and
// nowhere else. After a turn no byte of it is in the database, a log line, a stream event, the session view or
// an error body, and the memory forgets it when the conversation ends, when the time is up and after a restart.

const photo = new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'images', 'with-gps.jpg')));

function isNumberList(value: object): boolean {
  return Array.isArray(value) && value.length > 32 && value.every((x) => typeof x === 'number');
}

/** True when a value holds binary data anywhere inside it (a Buffer, a typed array or a long number list). */
function holdsBytes(value: unknown, seen = new Set<unknown>()): boolean {
  if (value === null || typeof value !== 'object' || seen.has(value)) return false;
  seen.add(value);
  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer || isNumberList(value)) return true;
  const inner = value instanceof Map ? [...value.values()] : Object.values(value);
  return inner.some((item) => holdsBytes(item, seen));
}

describe('Own photo privacy', () => {
  const v = new VideoTurns();
  let photoId = '';
  let sessionId = '';
  /** What was sent to the model: the one copy that is kept. */
  let kept = Buffer.alloc(0);
  const seenIn = (text: string) =>
    [kept, Buffer.from(photo)].some((bytes) => {
      const b64 = bytes.toString('base64');
      return text.includes(b64.slice(0, 80)) || text.includes(b64.slice(200, 280));
    });

  beforeAll(async () => {
    await v.start();
    sessionId = await v.session();
    const res = await v.upload(sessionId, photo, { text: 'My holiday.' });
    const accepted = res.events.find((e) => e.event === 'accepted');
    if (accepted?.event !== 'accepted') throw new Error('no accepted event');
    photoId = accepted.data.learnerMessage.images[0]?.id ?? '';
    kept = Buffer.from(v.requests.at(-1)?.pictures?.[0]?.data ?? []);
    // A second answer about it, a refusal and the final session view, to have every output to look in.
    await v.turn(sessionId, 'What do you see?');
    refused = await v.upload(sessionId, new Uint8Array([1, 2, 3]));
    res_ = res;
  });
  let refused: Awaited<ReturnType<VideoTurns['upload']>>;
  let res_: Awaited<ReturnType<VideoTurns['upload']>>;
  afterAll(() => v.stop());

  it('has something to look for', () => {
    expect(kept.byteLength).toBeGreaterThan(300);
    expect(v.t.app.get(PictureMemory).get(sessionId, photoId)?.bytes).toBeDefined();
  });

  it('puts no byte in the database', () => {
    expect(holdsBytes(v.t.store)).toBe(false);
    expect(seenIn(JSON.stringify([...v.t.store.messages, ...v.t.store.images]))).toBe(false);
  });

  it('puts no byte in any log line', () => {
    expect(v.t.logLines.length).toBeGreaterThan(0);
    expect(seenIn(v.t.logLines.join('\n'))).toBe(false);
  });

  it('puts no byte in any stream event or error body', () => {
    expect(seenIn(JSON.stringify(res_.events))).toBe(false);
    expect(refused.json).toBeDefined();
    expect(seenIn(JSON.stringify(refused))).toBe(false);
  });

  it('puts no byte in the session view and shows the photo as not kept', async () => {
    const res = await request(v.t.app.getHttpServer())
      .get(`/sessions/${sessionId}`)
      .set('x-user-id', v.userId)
      .expect(200);
    const body = JSON.stringify(res.body);
    expect(seenIn(body)).toBe(false);
    const learner = (
      res.body as { messages: Array<{ images: unknown[]; author: string }> }
    ).messages
      .filter((m) => m.author === 'learner')
      .flatMap((m) => m.images);
    expect(learner).toEqual([{ id: photoId, kind: 'upload', kept: false }]);
  });

  it('forgets the photo when the conversation ends', async () => {
    const memory = v.t.app.get(PictureMemory);
    expect(memory.get(sessionId, photoId)).toBeDefined();
    await request(v.t.app.getHttpServer())
      .post(`/sessions/${sessionId}/end`)
      .set('x-user-id', v.userId)
      .expect(200);
    expect(memory.get(sessionId, photoId)).toBeUndefined();
  });

  it('forgets the photo when the time is up', async () => {
    const id = await v.session();
    const res = await v.upload(id, photo);
    const accepted = res.events.find((e) => e.event === 'accepted');
    const mark = accepted?.event === 'accepted' ? accepted.data.learnerMessage.images[0]?.id : '';
    const memory = v.t.app.get(PictureMemory);
    expect(memory.get(id, mark ?? '')).toBeDefined();
    const later = Date.now() + 2 * 60 * 60 * 1000 + 1000;
    const spy = jest.spyOn(Date, 'now').mockReturnValue(later);
    try {
      expect(memory.get(id, mark ?? '')).toBeUndefined();
    } finally {
      spy.mockRestore();
    }
  });

  it('holds nothing after a restart: a new memory starts empty and the old one is cleared on shutdown', () => {
    const memory = v.t.app.get(PictureMemory) as InMemoryPictureMemory;
    memory.onModuleDestroy();
    expect(memory.sweep()).toBe(0);
    const fresh = new InMemoryPictureMemory({ ttlSec: 60, maxBytes: 1_048_576 });
    expect(fresh.get(sessionId, photoId)).toBeUndefined();
  });
});
