// T043 (feature 004, US2): the player of a reply's sentences, on a fake Web Audio.
// `npm test --workspace=web` (Node runs the TypeScript module directly: no imports).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { AudioQueuePlayer } from './audio-queue-player.ts';

const clip = (text) => Buffer.from(text).toString('base64');
const tick = () => new Promise((resolve) => setImmediate(resolve));

/** An AudioContext made of fakes: decoding gives `{ name }`, sources end when the test says. */
function fakeContext({ state = 'running', failDecode = false } = {}) {
  const context = {
    state,
    destination: { name: 'destination' },
    sources: [],
    analysers: [],
    resumed: 0,
    decodeAudioData(bytes) {
      if (failDecode) return Promise.reject(new Error('bad audio'));
      return Promise.resolve({ name: Buffer.from(bytes).toString() });
    },
    createBufferSource() {
      const source = {
        buffer: null,
        started: false,
        stopped: false,
        onended: null,
        connect(node) {
          this.connectedTo = node;
        },
        start() {
          this.started = true;
        },
        stop() {
          this.stopped = true;
        },
        /** The sound reached its end. */
        end() {
          this.onended?.();
        },
      };
      context.sources.push(source);
      return source;
    },
    createAnalyser() {
      const analyser = {
        connect(node) {
          this.connectedTo = node;
        },
      };
      context.analysers.push(analyser);
      return analyser;
    },
    resume() {
      context.resumed += 1;
      context.state = 'running';
      return Promise.resolve();
    },
  };
  return context;
}

function setup(options) {
  const context = fakeContext(options);
  const player = new AudioQueuePlayer(() => context);
  const events = [];
  player.subscribe((event) => events.push(event));
  return { context, player, events };
}

const names = (events) =>
  events.filter((e) => e.type === 'start' || e.type === 'end').map((e) => `${e.type}${e.index}`);

describe('AudioQueuePlayer', () => {
  it('plays sentences in order, one at a time, never overlapping', async () => {
    const { context, player, events } = setup();
    player.enqueue(0, clip('one'));
    player.enqueue(1, clip('two'));
    player.enqueue(2, clip('three'));
    await tick();

    assert.equal(context.sources.length, 1, 'only the first sentence plays');
    assert.equal(context.sources[0].buffer.name, 'one');
    assert.deepEqual(names(events), ['start0']);

    context.sources[0].end();
    assert.equal(context.sources.length, 2);
    assert.equal(context.sources[1].buffer.name, 'two');
    context.sources[1].end();
    context.sources[2].end();
    assert.deepEqual(names(events), ['start0', 'end0', 'start1', 'end1', 'start2', 'end2']);
    assert.equal(events.at(-1).type, 'idle');
  });

  it('keeps the order when a later sentence is decoded first', async () => {
    const context = fakeContext();
    const releases = [];
    context.decodeAudioData = (bytes) =>
      new Promise((resolve) =>
        releases.push(() => resolve({ name: Buffer.from(bytes).toString() })),
      );
    const player = new AudioQueuePlayer(() => context);
    player.enqueue(0, clip('one'));
    player.enqueue(1, clip('two'));
    releases[1]();
    await tick();
    assert.equal(context.sources.length, 0, 'sentence 1 waits for sentence 0');
    releases[0]();
    await tick();
    assert.equal(context.sources[0].buffer.name, 'one');
  });

  it('skips a sentence without audio and goes on with the next', async () => {
    const { context, player, events } = setup();
    player.enqueue(0, clip('one'));
    player.enqueue(1, null);
    player.enqueue(2, clip('three'));
    await tick();
    context.sources[0].end();
    assert.equal(context.sources[1].buffer.name, 'three');
    assert.deepEqual(names(events), ['start0', 'end0', 'start2']);
  });

  it('goes idle at once when the only sentence has no audio', () => {
    const { player, events } = setup();
    player.enqueue(0, null);
    assert.deepEqual(
      events.map((e) => e.type),
      ['idle'],
    );
    assert.equal(player.busy, false);
  });

  it('skips a sentence that cannot be decoded', async () => {
    const { context, player, events } = setup({ failDecode: true });
    player.enqueue(0, clip('broken'));
    await tick();
    assert.equal(context.sources.length, 0);
    assert.equal(events.at(-1).type, 'idle');
  });

  it('tells the callback which sentence starts', async () => {
    const { context, player, events } = setup();
    player.enqueue(0, clip('one'));
    player.enqueue(1, clip('two'));
    await tick();
    context.sources[0].end();
    assert.deepEqual(
      events.filter((e) => e.type === 'start').map((e) => e.index),
      [0, 1],
    );
  });

  it('stop() silences the current sentence and forgets the queue', async () => {
    const { context, player, events } = setup();
    player.enqueue(0, clip('one'));
    player.enqueue(1, clip('two'));
    await tick();
    player.stop();
    assert.equal(context.sources[0].stopped, true);
    assert.equal(events.at(-1).type, 'idle');
    context.sources[0].end(); // a late "ended" does nothing
    assert.equal(context.sources.length, 1);

    // The next reply starts again at sentence 0.
    player.enqueue(0, clip('new'));
    await tick();
    assert.equal(context.sources[1].buffer.name, 'new');
  });

  it('drops a sentence that finished decoding after stop()', async () => {
    const context = fakeContext();
    let release = () => undefined;
    context.decodeAudioData = () =>
      new Promise((resolve) => {
        release = () => resolve({ name: 'late' });
      });
    const player = new AudioQueuePlayer(() => context);
    player.enqueue(0, clip('late'));
    player.stop();
    release();
    await tick();
    assert.equal(context.sources.length, 0);
  });

  it('stays blocked until unlock() when the browser keeps sound locked', async () => {
    const { context, player, events } = setup({ state: 'suspended' });
    context.resume = () => {
      context.resumed += 1;
      return new Promise(() => undefined); // no click yet: it never settles
    };
    player.enqueue(0, clip('one'));
    await tick();
    assert.equal(player.blocked, true);
    assert.equal(context.sources.length, 0);
    assert.deepEqual(
      events.filter((e) => e.type === 'blocked'),
      [{ type: 'blocked', blocked: true }],
    );

    context.resume = () => {
      context.state = 'running';
      return Promise.resolve();
    };
    await player.unlock();
    assert.equal(player.blocked, false);
    assert.equal(context.sources[0].buffer.name, 'one');
    assert.deepEqual(names(events), ['start0']);
  });

  it('exposes a volume analyser wired to the output', async () => {
    const { context, player } = setup();
    assert.equal(player.analyser, null);
    player.enqueue(0, clip('one'));
    await tick();
    assert.equal(player.analyser, context.analysers[0]);
    assert.equal(context.analysers[0].connectedTo, context.destination);
    assert.equal(context.sources[0].connectedTo, context.analysers[0]);
  });
});
