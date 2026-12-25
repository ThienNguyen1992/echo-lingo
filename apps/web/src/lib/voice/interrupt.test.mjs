// T068 (feature 004, US4): cutting in while the partner speaks.
// `npm test --workspace=web` (Node runs the TypeScript modules directly: no imports).
import assert from 'node:assert/strict';
import { describe, it, mock } from 'node:test';

import { AudioQueuePlayer } from './audio-queue-player.ts';
import {
  INTERRUPT_WAIT_MS,
  interruptReply,
  sendAfterInterrupt,
  waitForReplyDone,
} from './interrupt.ts';

const clip = (text) => Buffer.from(text).toString('base64');
const tick = () => new Promise((resolve) => setImmediate(resolve));

function fakeContext() {
  const context = {
    state: 'running',
    destination: {},
    sources: [],
    decodeAudioData: (bytes) => Promise.resolve({ name: Buffer.from(bytes).toString() }),
    createBufferSource() {
      const source = {
        started: false,
        stopped: false,
        onended: null,
        connect() {},
        start() {
          this.started = true;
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

/** A conversation that can be "replying" and tells its listeners when that changes. */
function fakeReply(replying) {
  const listeners = new Set();
  let busy = replying;
  return {
    isDone: () => !busy,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    finish() {
      busy = false;
      for (const listener of [...listeners]) listener();
    },
    get listening() {
      return listeners.size;
    },
  };
}

describe('player.stop() silences at once (SC-004)', () => {
  it('stops the sound being played and plays nothing queued, with no timer involved', async () => {
    mock.timers.enable({ apis: ['setTimeout', 'setInterval'] });
    try {
      const context = fakeContext();
      const player = new AudioQueuePlayer(() => context);
      await player.unlock();
      player.enqueue(0, clip('one'));
      player.enqueue(1, clip('two'));
      await tick();
      assert.equal(context.sources.length, 1);
      assert.equal(context.sources[0].started, true);

      const events = [];
      player.subscribe((event) => events.push(event.type));
      player.stop();
      // Synchronous: well inside the 0.5 s of SC-004, whatever the clock does afterwards.
      assert.equal(context.sources[0].stopped, true);
      mock.timers.tick(500);
      await tick();
      assert.equal(context.sources.length, 1, 'the second sentence is never played');
      assert.equal(player.busy, false);
      assert.ok(events.includes('idle'));
    } finally {
      mock.timers.reset();
    }
  });

  it('drops a sentence that arrives after the stop (still being decoded)', async () => {
    const context = fakeContext();
    const player = new AudioQueuePlayer(() => context);
    await player.unlock();
    player.enqueue(0, clip('late'));
    player.stop();
    await tick();
    assert.equal(context.sources.length, 0);
  });
});

describe('interruptReply', () => {
  it('silences the player and sends turn:cancel when a reply is running', () => {
    const calls = [];
    const cut = interruptReply({
      isReplying: () => true,
      silence: () => calls.push('silence'),
      cancel: () => calls.push('cancel'),
    });
    assert.equal(cut, true);
    assert.deepEqual(calls, ['silence', 'cancel']);
  });

  it('does nothing when no reply is running', () => {
    const calls = [];
    const cut = interruptReply({
      isReplying: () => false,
      silence: () => calls.push('silence'),
      cancel: () => calls.push('cancel'),
    });
    assert.equal(cut, false);
    assert.deepEqual(calls, []);
  });
});

describe('sending the recording after an interruption', () => {
  it('sends at once when no reply runs', async () => {
    const sent = [];
    const result = await sendAfterInterrupt(fakeReply(false), () => sent.push('audio'));
    assert.equal(result, 'sent');
    assert.deepEqual(sent, ['audio']);
  });

  it('waits for reply:done and then sends', async () => {
    const reply = fakeReply(true);
    const sent = [];
    const pending = sendAfterInterrupt(reply, () => sent.push('audio'));
    await tick();
    assert.deepEqual(sent, [], 'not before the stopped reply is closed');
    reply.finish();
    assert.equal(await pending, 'sent');
    assert.deepEqual(sent, ['audio']);
    assert.equal(reply.listening, 0, 'the listener is removed');
  });

  it('gives up after at most 2 s and drops the recording', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      assert.equal(INTERRUPT_WAIT_MS, 2000);
      const reply = fakeReply(true);
      const sent = [];
      let result = null;
      const pending = sendAfterInterrupt(reply, () => sent.push('audio')).then((r) => (result = r));
      mock.timers.tick(1999);
      await tick();
      assert.equal(result, null, 'still waiting at 1.999 s');
      mock.timers.tick(1);
      await pending;
      assert.equal(result, 'busy');
      assert.deepEqual(sent, []);
      assert.equal(reply.listening, 0);
    } finally {
      mock.timers.reset();
    }
  });

  it('counts a reply that ends right at the deadline as done, once', async () => {
    mock.timers.enable({ apis: ['setTimeout'] });
    try {
      const reply = fakeReply(true);
      const pending = waitForReplyDone(reply, 2000);
      reply.finish();
      mock.timers.tick(5000); // the deadline passes afterwards: it must not change the answer
      assert.equal(await pending, true);
      assert.equal(reply.listening, 0);
    } finally {
      mock.timers.reset();
    }
  });
});
