/**
 * Port for "what time is it" (feature 009, research R2): the stage rules read the service's clock
 * through this class so tests can move time without waiting (Dependency Inversion).
 */
export abstract class Clock {
  abstract now(): Date;
}

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
