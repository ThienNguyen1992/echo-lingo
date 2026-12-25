// T074 (feature 004, US5): a new replay stops any other playback, and only the newest plays.
// `npm test --workspace=web` (Node runs the TypeScript modules directly: no imports).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AudioQueuePlayer } from './audio-queue-player.ts';
import { createReplayGuard } from './replay-guard.ts';

const clip = (text) => Buffer.from(text).toString('base64');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function fakeContext() {
  const context = {
    state: 'running',
    destination: {},
    played: [],
    sources: [],
    decodeAudioData: (bytes) => Promise.resolve({ name: Buffer.from(bytes).toString() }),
    createBufferSource() {
      const source = {
        buffer: null,
        stopped: false,
        onended: null,
        connect() {},
        start() {
          context.played.push(this.buffer.name);
        },
        stop() {
          this.stopped = true;
        },
      };
      context.sources.push(source);
      return source;
    },
    createAnalyser: () => ({ connect() {} }),
    resume: () => Promise.resolve(),
  };
  return context;
}

/** What `useReplyVoice.speak` does with a replay stream, with the stream played by the test. */
function speakWith(guard, player) {
  player.stop();
  const run = guard.begin();
  return {
    run,
    /** A sentence of this replay arrives. */
    deliver(index, text) {
      if (run.current()) player.enqueue(index, clip(text));
    },
  };
}

describe('replay guard', () => {
  it('a new replay ends the one before it', () => {
    const guard = createReplayGuard();
    const first = guard.begin();
    assert.equal(first.current(), true);
    const second = guard.begin();
    assert.equal(first.current(), false);
    assert.equal(first.signal.aborted, true, 'its request is aborted');
    assert.equal(second.current(), true);
    assert.equal(second.signal.aborted, false);
  });

  it('cancel ends the running replay, and is safe with none running', () => {
    const guard = createReplayGuard();
    guard.cancel();
    const run = guard.begin();
    guard.cancel();
    assert.equal(run.current(), false);
    assert.equal(run.signal.aborted, true);
  });
});

describe('two replays one after the other', () => {
  it('stops the first one at once and plays only the newest', async () => {
    const context = fakeContext();
    const player = new AudioQueuePlayer(() => context);
    await player.unlock();
    const guard = createReplayGuard();

    const first = speakWith(guard, player);
    first.deliver(0, 'first-0');
    await tick();
    assert.deepEqual(context.played, ['first-0']);

    // The learner presses "listen again" on another reply while the first is being heard.
    const second = speakWith(guard, player);
    assert.equal(context.sources[0].stopped, true, 'the first sound is stopped');
    first.deliver(1, 'first-1'); // still arriving from the old request: ignored
    second.deliver(0, 'second-0');
    second.deliver(1, 'second-1');
    await tick();
    context.sources.at(-1).onended?.();
    await tick();
    assert.deepEqual(context.played, ['first-0', 'second-0', 'second-1']);
  });

  it('three replays in a row leave only the last one playing', async () => {
    const context = fakeContext();
    const player = new AudioQueuePlayer(() => context);
    await player.unlock();
    const guard = createReplayGuard();
    const runs = [speakWith(guard, player), speakWith(guard, player), speakWith(guard, player)];
    runs.forEach((run, n) => run.deliver(0, `run-${n}`));
    await tick();
    assert.deepEqual(context.played, ['run-2']);
  });
});
