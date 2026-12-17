import { ResilientCall } from '../src/resilience/resilient-call';

// T009 (feature 007): the deadline and breaker taken out of the video searcher, tried with its own errors.
class Busy extends Error {}
class Gone extends Error {}

const make = (
  extra: { timeoutMs?: number; volumeThreshold?: number; resetTimeoutMs?: number } = {},
) =>
  new ResilientCall<string>({
    timeoutMs: extra.timeoutMs ?? 1000,
    volumeThreshold: extra.volumeThreshold,
    resetTimeoutMs: extra.resetTimeoutMs,
    label: 'test call',
    isExpected: (error) => error instanceof Busy,
    isUnavailable: (error) => error instanceof Gone,
    unavailable: (reason) => new Gone(reason),
  });

describe('ResilientCall', () => {
  it('returns what the call returns', async () => {
    await expect(make().execute(async () => 'ok')).resolves.toBe('ok');
  });

  it('turns a timeout into the unavailable error and aborts the call', async () => {
    let aborted = false;
    const call = make({ timeoutMs: 20 });
    const result = call.execute(
      (signal) =>
        new Promise<string>((resolve) => {
          signal.addEventListener('abort', () => {
            aborted = true;
            resolve('late');
          });
        }),
    );
    await expect(result).rejects.toThrow(new Gone('the test call timed out'));
    expect(aborted).toBe(true);
  });

  it('aborts when the caller aborts', async () => {
    const controller = new AbortController();
    const result = make().execute(() => new Promise<string>(() => undefined), controller.signal);
    controller.abort();
    await expect(result).rejects.toBeInstanceOf(Gone);
  });

  it('passes expected answers and its own unavailable error through untouched', async () => {
    const busy = new Busy('allowance');
    const gone = new Gone('down');
    await expect(
      make().execute(async () => {
        throw busy;
      }),
    ).rejects.toBe(busy);
    await expect(
      make().execute(async () => {
        throw gone;
      }),
    ).rejects.toBe(gone);
  });

  it('maps any other failure to the unavailable error', async () => {
    await expect(
      make().execute(async () => {
        throw new TypeError('boom');
      }),
    ).rejects.toThrow(new Gone('the test call failed'));
  });

  it('opens after repeated failures, answers at once, and ignores expected answers', async () => {
    const call = make({ volumeThreshold: 2, resetTimeoutMs: 60_000 });
    let calls = 0;
    const fail = async (): Promise<string> => {
      calls += 1;
      throw new TypeError('boom');
    };
    for (let i = 0; i < 3; i += 1) await call.execute(fail).catch(() => undefined);
    const before = calls;
    await expect(call.execute(fail)).rejects.toThrow(new Gone('the test call is paused'));
    expect(calls).toBe(before);

    const fresh = make({ volumeThreshold: 2, resetTimeoutMs: 60_000 });
    for (let i = 0; i < 6; i += 1) {
      await fresh
        .execute(async () => {
          throw new Busy('allowance');
        })
        .catch(() => undefined);
    }
    await expect(fresh.execute(async () => 'still closed')).resolves.toBe('still closed');
  });
});
