// T027 (feature 004, US1): the rules of recording a spoken turn. `npm test --workspace=web`
// (Node runs the TypeScript modules directly: they only have type imports).
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { classifyMicError, micProblemText, UNSUPPORTED_NOTE } from './mic-errors.ts';
import {
  isRecordingSupported,
  MAX_RECORDING_MS,
  MIN_RECORDING_MS,
  pickMimeType,
  Recorder,
  spaceStartsRecording,
} from './recorder.ts';

/** A browser made of fakes: a controllable clock, timers, microphone and MediaRecorder. */
function fakeBrowser({ micError } = {}) {
  const browser = {
    time: 0,
    timers: [],
    streams: [],
    recorders: [],
    getUserMediaCalls: 0,
    releaseMic: undefined,
  };
  class FakeRecorder {
    static isTypeSupported = (mime) => mime === 'audio/webm;codecs=opus';
    mimeType = 'audio/webm;codecs=opus';
    ondataavailable = null;
    onstop = null;
    onerror = null;
    constructor() {
      browser.recorders.push(this);
    }
    start() {
      this.started = true;
    }
    stop() {
      this.ondataavailable?.({ data: { size: 4 } });
      this.onstop?.();
    }
  }
  const env = {
    getUserMedia: async () => {
      browser.getUserMediaCalls += 1;
      if (browser.releaseMic) await new Promise((resolve) => (browser.releaseMic = resolve));
      if (micError) throw Object.assign(new Error('mic'), { name: micError });
      const stream = { stopped: false, getTracks: () => [{ stop: () => (stream.stopped = true) }] };
      browser.streams.push(stream);
      return stream;
    },
    MediaRecorder: FakeRecorder,
    now: () => browser.time,
    setTimeout: (callback, ms) => {
      const timer = { callback, ms, cleared: false };
      browser.timers.push(timer);
      return timer;
    },
    clearTimeout: (timer) => (timer.cleared = true),
    makeBlob: (chunks, mime) => ({ chunks, mime }),
  };
  return { browser, env };
}

describe('Recorder', () => {
  let events;
  let statuses;
  const make = (options) => {
    const { browser, env } = fakeBrowser(options);
    events = [];
    statuses = [];
    const recorder = new Recorder(
      env,
      (event) => events.push(event),
      (status) => statuses.push(status),
    );
    return { browser, recorder };
  };

  it('records while held and delivers the clip on release, with the best supported type', async () => {
    const { browser, recorder } = make();
    await recorder.start();
    assert.equal(recorder.current, 'recording');
    browser.time = 1800;
    recorder.stop();

    assert.equal(events.length, 1);
    assert.equal(events[0].type, 'recorded');
    assert.equal(events[0].durationMs, 1800);
    assert.equal(events[0].mime, 'audio/webm;codecs=opus');
    assert.equal(events[0].hitLimit, false);
    assert.equal(recorder.current, 'idle');
    assert.deepEqual(statuses, ['requesting', 'recording', 'idle']);
    assert.equal(browser.streams[0].stopped, true, 'the microphone is released');
  });

  it('drops a clip under 0.5 s with a "too short" event and sends nothing', async () => {
    const { browser, recorder } = make();
    await recorder.start();
    browser.time = MIN_RECORDING_MS - 1;
    recorder.stop();
    assert.deepEqual(
      events.map((e) => e.type),
      ['tooShort'],
    );
    assert.equal(recorder.current, 'idle');
  });

  it('accepts a clip of exactly 0.5 s', async () => {
    const { browser, recorder } = make();
    await recorder.start();
    browser.time = MIN_RECORDING_MS;
    recorder.stop();
    assert.equal(events[0].type, 'recorded');
  });

  it('stops by itself at 60 s and still delivers what was said', async () => {
    const { browser, recorder } = make();
    await recorder.start();
    const limit = browser.timers.find((t) => t.ms === MAX_RECORDING_MS);
    assert.ok(limit, 'a 60 s timer is set');
    browser.time = MAX_RECORDING_MS;
    limit.callback();
    assert.equal(events[0].type, 'recorded');
    assert.equal(events[0].hitLimit, true);
    assert.equal(events[0].durationMs, MAX_RECORDING_MS);
    assert.equal(limit.cleared, true);
  });

  it('allows one recording at a time: a second start is ignored', async () => {
    const { browser, recorder } = make();
    await recorder.start();
    await recorder.start();
    assert.equal(browser.getUserMediaCalls, 1);
    assert.equal(browser.recorders.length, 1);
    // Also while the microphone is still being requested.
    const second = make();
    const first = second.recorder.start();
    await second.recorder.start();
    await first;
    assert.equal(second.browser.getUserMediaCalls, 1);
  });

  it('a release while the browser still asks for the microphone ends the clip as too short', async () => {
    const { browser, recorder } = make();
    browser.releaseMic = () => undefined;
    const starting = recorder.start();
    recorder.stop();
    browser.releaseMic();
    await starting;
    assert.deepEqual(
      events.map((e) => e.type),
      ['tooShort'],
    );
    assert.equal(recorder.current, 'idle');
  });

  it('discard() throws the recording away without delivering it', async () => {
    const { browser, recorder } = make();
    await recorder.start();
    browser.time = 3000;
    recorder.discard();
    assert.deepEqual(events, []);
    assert.equal(recorder.current, 'idle');
    assert.equal(browser.streams[0].stopped, true);
  });

  it('a refused microphone is reported as a problem, and the recorder can start again', async () => {
    const { recorder } = make({ micError: 'NotAllowedError' });
    await recorder.start();
    assert.deepEqual(events, [{ type: 'problem', problem: 'denied' }]);
    assert.equal(recorder.current, 'idle');
    await recorder.start();
    assert.equal(events.length, 2);
  });

  it('reports a problem when the browser has no recording API', async () => {
    const recorder = new Recorder(
      { now: () => 0, setTimeout: () => 0, clearTimeout: () => undefined, makeBlob: () => null },
      (event) => (events = [event]),
    );
    await recorder.start();
    assert.deepEqual(events, [{ type: 'problem', problem: 'failed' }]);
  });
});

describe('support and microphone problems', () => {
  it('needs both getUserMedia and MediaRecorder', () => {
    assert.equal(isRecordingSupported({}), false);
    assert.equal(isRecordingSupported({ getUserMedia: () => {} }), false);
    assert.equal(isRecordingSupported({ MediaRecorder: function Fake() {} }), false);
    const both = { getUserMedia: () => {}, MediaRecorder: function Fake() {} };
    assert.equal(isRecordingSupported(both), true);
  });

  it('names the unsupported case in Vietnamese', () => {
    assert.match(UNSUPPORTED_NOTE, /chưa hỗ trợ ghi âm/);
  });

  it('picks the first supported type, or none', () => {
    assert.equal(pickMimeType({ isTypeSupported: (m) => m === 'audio/mp4' }), 'audio/mp4');
    assert.equal(pickMimeType({ isTypeSupported: () => false }), undefined);
    assert.equal(pickMimeType({}), undefined);
  });

  it('turns browser errors into help the learner can act on', () => {
    const names = {
      NotAllowedError: 'denied',
      SecurityError: 'denied',
      NotFoundError: 'no-device',
      NotReadableError: 'busy',
      SomethingElse: 'failed',
    };
    for (const [name, problem] of Object.entries(names)) {
      assert.equal(classifyMicError({ name }), problem, name);
    }
    assert.equal(classifyMicError(null), 'failed');
    for (const problem of ['denied', 'no-device', 'busy', 'failed']) {
      assert.match(micProblemText(problem), /micro/i);
    }
    assert.match(micProblemText('denied'), /ổ khóa/);
  });
});

describe('the Space-key rule', () => {
  it('records only when no text field has focus', () => {
    assert.equal(spaceStartsRecording(null), true);
    assert.equal(spaceStartsRecording({ tagName: 'BODY' }), true);
    assert.equal(spaceStartsRecording({ tagName: 'BUTTON' }), true);
    assert.equal(spaceStartsRecording({ tagName: 'TEXTAREA' }), false);
    assert.equal(spaceStartsRecording({ tagName: 'input' }), false);
    assert.equal(spaceStartsRecording({ tagName: 'SELECT' }), false);
    assert.equal(spaceStartsRecording({ tagName: 'DIV', isContentEditable: true }), false);
  });
});
