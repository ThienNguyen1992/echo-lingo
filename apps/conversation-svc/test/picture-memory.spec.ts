import { InMemoryPictureMemory } from '../src/images/in-memory-picture.memory';
import type { StoredPicture } from '../src/images/picture-memory';

// T021 (feature 007, FR-026, research R6): the pictures of a conversation wait in memory only.
const SESSION = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const OTHER = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';
const picture = (size = 10, fill = 1): StoredPicture => ({
  mime: 'image/jpeg',
  bytes: new Uint8Array(size).fill(fill),
});

function setup(limits: { ttlSec?: number; maxBytes?: number } = {}) {
  let now = 1_000_000;
  const memory = new InMemoryPictureMemory({ ttlSec: 7200, maxBytes: 1000, ...limits }, () => now);
  return { memory, advance: (ms: number) => (now += ms) };
}

describe('InMemoryPictureMemory', () => {
  it('gives back what was put, for that session and picture only', () => {
    const { memory } = setup();
    expect(memory.put(SESSION, 'a', picture(10, 7))).toBe(true);
    expect(memory.get(SESSION, 'a')?.bytes[0]).toBe(7);
    expect(memory.get(SESSION, 'b')).toBeUndefined();
    expect(memory.get(OTHER, 'a')).toBeUndefined();
  });

  it('keeps at most three pictures per session: the oldest leaves first', () => {
    const { memory } = setup();
    for (const id of ['a', 'b', 'c', 'd']) memory.put(SESSION, id, picture());
    expect(memory.get(SESSION, 'a')).toBeUndefined();
    expect(['b', 'c', 'd'].map((id) => memory.get(SESSION, id) !== undefined)).toEqual([
      true,
      true,
      true,
    ]);
    memory.put(OTHER, 'x', picture());
    expect(memory.get(SESSION, 'b')).toBeDefined();
  });

  it('keeps within the byte limit of all sessions: the oldest picture leaves first', () => {
    const { memory } = setup({ maxBytes: 100 });
    memory.put(SESSION, 'a', picture(60));
    memory.put(OTHER, 'b', picture(30));
    memory.put(OTHER, 'c', picture(30));
    expect(memory.get(SESSION, 'a')).toBeUndefined();
    expect(memory.get(OTHER, 'b')).toBeDefined();
    expect(memory.get(OTHER, 'c')).toBeDefined();
  });

  it('does not keep a picture bigger than the whole memory, and keeps what was there', () => {
    const { memory } = setup({ maxBytes: 100 });
    memory.put(SESSION, 'a', picture(50));
    expect(memory.put(SESSION, 'big', picture(101))).toBe(false);
    expect(memory.get(SESSION, 'big')).toBeUndefined();
    expect(memory.get(SESSION, 'a')).toBeDefined();
  });

  it('replaces a picture put again under the same key without counting it twice', () => {
    const { memory } = setup({ maxBytes: 100 });
    memory.put(SESSION, 'a', picture(60, 1));
    memory.put(SESSION, 'a', picture(60, 2));
    expect(memory.get(SESSION, 'a')?.bytes[0]).toBe(2);
    expect(memory.put(OTHER, 'b', picture(40))).toBe(true);
    expect(memory.get(SESSION, 'a')).toBeDefined();
  });

  it('forgets a picture after the time limit, when asked for and when swept', () => {
    const { memory, advance } = setup({ ttlSec: 60 });
    memory.put(SESSION, 'a', picture());
    memory.put(SESSION, 'b', picture());
    advance(59_000);
    expect(memory.get(SESSION, 'a')).toBeDefined();
    advance(2000);
    expect(memory.get(SESSION, 'a')).toBeUndefined();
    expect(memory.sweep()).toBe(1);
    expect(memory.sweep()).toBe(0);
    expect(memory.get(SESSION, 'b')).toBeUndefined();
  });

  it('frees the bytes of what expired, so there is room again', () => {
    const { memory, advance } = setup({ ttlSec: 60, maxBytes: 100 });
    memory.put(SESSION, 'a', picture(100));
    advance(61_000);
    expect(memory.put(OTHER, 'b', picture(100))).toBe(true);
    expect(memory.get(OTHER, 'b')).toBeDefined();
  });

  it("forgets every picture of a session when it ends, and only that session's", () => {
    const { memory } = setup();
    memory.put(SESSION, 'a', picture());
    memory.put(SESSION, 'b', picture());
    memory.put(OTHER, 'c', picture());
    memory.forgetSession(SESSION);
    expect(memory.get(SESSION, 'a')).toBeUndefined();
    expect(memory.get(SESSION, 'b')).toBeUndefined();
    expect(memory.get(OTHER, 'c')).toBeDefined();
  });

  it('sweeps on a timer that does not keep the process alive, and stops it on shutdown', () => {
    jest.useFakeTimers();
    try {
      const memory = new InMemoryPictureMemory({ ttlSec: 60, maxBytes: 1000 });
      memory.onModuleInit();
      memory.put(SESSION, 'a', picture());
      jest.advanceTimersByTime(61_000);
      jest.advanceTimersByTime(60_000);
      expect(memory.get(SESSION, 'a')).toBeUndefined();
      memory.onModuleDestroy();
      expect(jest.getTimerCount()).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('holds nothing after shutdown', () => {
    const { memory } = setup();
    memory.put(SESSION, 'a', picture());
    memory.onModuleDestroy();
    expect(memory.get(SESSION, 'a')).toBeUndefined();
  });
});
