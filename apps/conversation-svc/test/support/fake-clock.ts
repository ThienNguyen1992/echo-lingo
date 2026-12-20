import { Clock } from '../../src/mc/clock';

/**
 * A clock the test moves by hand (feature 009). It starts at the real time and moves one
 * millisecond per reading, so things ordered by time keep a stable order; `advance` jumps ahead.
 */
export class FakeClock extends Clock {
  constructor(private current: Date = new Date()) {
    super();
  }

  now(): Date {
    const reading = this.current;
    this.current = new Date(reading.getTime() + 1);
    return reading;
  }

  set(time: Date): void {
    this.current = new Date(time);
  }

  /** Moves forward by `seconds`. */
  advance(seconds: number): void {
    this.current = new Date(this.current.getTime() + seconds * 1000);
  }
}
