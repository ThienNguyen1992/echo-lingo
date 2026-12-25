import { OrderedSynthesis } from '../src/speech/ordered-synthesis';
import type { SynthesizedSpeech } from '../src/speech/speech-client';

// T039 (feature 004, US2): sentences are made in parallel but delivered in order.

const speech = (text: string): SynthesizedSpeech => ({
  audio: Buffer.from(text),
  mime: 'audio/ogg',
  durationMs: 100,
});

/** A synthesize function whose calls finish only when the test says so. */
function manual() {
  const calls: {
    text: string;
    finish: (value: SynthesizedSpeech | null) => void;
    fail: () => void;
  }[] = [];
  const synthesize = (text: string): Promise<SynthesizedSpeech | null> =>
    new Promise((resolve, reject) => {
      calls.push({ text, finish: resolve, fail: () => reject(new Error('down')) });
    });
  return { calls, synthesize };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

describe('OrderedSynthesis', () => {
  it('delivers in sentence order even when later sentences finish first', async () => {
    const { calls, synthesize } = manual();
    const delivered: [number, string | null][] = [];
    const queue = new OrderedSynthesis(
      synthesize,
      (index, spoken) => delivered.push([index, spoken ? spoken.audio.toString() : null]),
      { concurrency: 3, signal: new AbortController().signal },
    );
    queue.submit('one');
    queue.submit('two');
    queue.submit('three');
    calls[2]?.finish(speech('three'));
    calls[1]?.finish(speech('two'));
    await tick();
    expect(delivered).toEqual([]);
    calls[0]?.finish(speech('one'));
    await queue.drain();
    expect(delivered).toEqual([
      [0, 'one'],
      [1, 'two'],
      [2, 'three'],
    ]);
  });

  it('never runs more than the allowed number at the same time', async () => {
    const { calls, synthesize } = manual();
    const queue = new OrderedSynthesis(synthesize, () => undefined, {
      concurrency: 2,
      signal: new AbortController().signal,
    });
    for (const text of ['a', 'b', 'c', 'd']) queue.submit(text);
    await tick();
    expect(calls.map((call) => call.text)).toEqual(['a', 'b']);
    calls[0]?.finish(speech('a'));
    await tick();
    expect(calls.map((call) => call.text)).toEqual(['a', 'b', 'c']);
    calls[1]?.finish(speech('b'));
    calls[2]?.finish(speech('c'));
    await tick();
    calls[3]?.finish(speech('d'));
    await queue.drain();
  });

  it('drops pending sentences and delivers nothing more after an abort', async () => {
    const { calls, synthesize } = manual();
    const delivered: number[] = [];
    const controller = new AbortController();
    const queue = new OrderedSynthesis(synthesize, (index) => delivered.push(index), {
      concurrency: 1,
      signal: controller.signal,
    });
    queue.submit('a');
    queue.submit('b');
    queue.submit('c');
    await tick();
    controller.abort();
    calls[0]?.finish(speech('a'));
    await queue.drain();
    await tick();
    expect(delivered).toEqual([]);
    expect(calls).toHaveLength(1);
    queue.submit('d');
    await tick();
    expect(calls).toHaveLength(1);
  });

  it('retries a failed sentence once, then delivers null and carries on', async () => {
    const attempts: string[] = [];
    const delivered: [number, boolean][] = [];
    const queue = new OrderedSynthesis(
      (text) => {
        attempts.push(text);
        if (text === 'bad') return Promise.reject(new Error('down'));
        return Promise.resolve(speech(text));
      },
      (index, spoken) => delivered.push([index, spoken !== null]),
      { concurrency: 2, signal: new AbortController().signal },
    );
    queue.submit('good');
    queue.submit('bad');
    queue.submit('fine');
    await queue.drain();
    expect(delivered).toEqual([
      [0, true],
      [1, false],
      [2, true],
    ]);
    expect(attempts.filter((text) => text === 'bad')).toHaveLength(2);
  });

  it('succeeds when the retry works', async () => {
    let calls = 0;
    const delivered: boolean[] = [];
    const queue = new OrderedSynthesis(
      () => {
        calls += 1;
        return Promise.resolve(calls === 1 ? null : speech('x'));
      },
      (_index, spoken) => delivered.push(spoken !== null),
      { concurrency: 1, signal: new AbortController().signal },
    );
    queue.submit('x');
    await queue.drain();
    expect(delivered).toEqual([true]);
    expect(calls).toBe(2);
  });

  it('drain resolves at once when nothing was submitted', async () => {
    const queue = new OrderedSynthesis(
      () => Promise.resolve(null),
      () => undefined,
      {
        concurrency: 1,
        signal: new AbortController().signal,
      },
    );
    await expect(queue.drain()).resolves.toBeUndefined();
  });
});
