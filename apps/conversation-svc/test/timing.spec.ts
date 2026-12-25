import { StageTimer } from '../src/turns/timing';

// T021 (feature 004): the stage timer behind FR-029 (sttMs, firstTokenMs, firstAudioMs, totalMs).

function clock(...times: number[]) {
  let i = 0;
  return () => times[Math.min(i++, times.length - 1)] ?? 0;
}

describe('StageTimer', () => {
  it('measures each stage from the start of the turn', () => {
    const timer = new StageTimer(clock(1000, 1812, 2430, 2900, 4100));
    timer.mark('sttMs');
    timer.mark('firstTokenMs');
    timer.mark('firstAudioMs');
    timer.mark('totalMs');
    expect(timer.timings()).toEqual({
      sttMs: 812,
      firstTokenMs: 1430,
      firstAudioMs: 1900,
      totalMs: 3100,
    });
  });

  it('keeps the first mark of a stage (a later one is ignored)', () => {
    const timer = new StageTimer(clock(0, 100, 900));
    timer.mark('firstAudioMs');
    timer.mark('firstAudioMs');
    expect(timer.timings()).toEqual({ firstAudioMs: 100 });
  });

  it('takes a duration measured elsewhere, rounded to whole milliseconds', () => {
    const timer = new StageTimer(clock(0));
    timer.set('sttMs', 640.6);
    timer.set('sttMs', 5);
    expect(timer.timings()).toEqual({ sttMs: 641 });
  });

  it('reports only the stages seen so far, in a fixed order, as numbers only', () => {
    const timer = new StageTimer(clock(0, 50, 70));
    timer.mark('totalMs');
    timer.mark('sttMs');
    expect(timer.toLogLine()).toBe('sttMs=70 totalMs=50');
    expect(timer.has('sttMs')).toBe(true);
    expect(timer.has('firstAudioMs')).toBe(false);
    expect(new StageTimer().toLogLine()).toBe('');
  });

  it('never goes below zero if the clock steps back', () => {
    const timer = new StageTimer(clock(500, 400));
    timer.mark('sttMs');
    expect(timer.timings()).toEqual({ sttMs: 0 });
  });

  it('works with the real clock', async () => {
    const timer = new StageTimer();
    await new Promise((resolve) => setTimeout(resolve, 15));
    timer.mark('totalMs');
    expect(timer.timings().totalMs).toBeGreaterThanOrEqual(10);
  });
});
