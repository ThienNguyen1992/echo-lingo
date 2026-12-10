import { Injectable } from '@nestjs/common';

interface Misses {
  attempts: number;
  phrase?: string;
}

/** Sessions remembered at most; the oldest are forgotten first (a restart forgets all, which is fine). */
const MAX_SESSIONS = 5_000;

/**
 * T062: how many recordings in a row were not understood, per session, in memory (research R5).
 * The third miss asks the learner to move closer or type; an understood recording or a typed
 * message starts the count again. It also remembers the last phrase so the next one differs.
 */
@Injectable()
export class RepeatCounter {
  private readonly sessions = new Map<string, Misses>();

  /** Counts one more miss; returns how many in a row and the phrase said last time. */
  fail(sessionId: string): { attempts: number; previous?: string } {
    const before = this.sessions.get(sessionId);
    const attempts = (before?.attempts ?? 0) + 1;
    this.sessions.delete(sessionId); // re-inserted below: most recent last
    this.sessions.set(sessionId, { attempts, phrase: before?.phrase });
    if (this.sessions.size > MAX_SESSIONS) {
      const oldest = this.sessions.keys().next().value;
      if (oldest !== undefined) this.sessions.delete(oldest);
    }
    return { attempts, previous: before?.phrase };
  }

  /** Remembers the phrase just said. */
  said(sessionId: string, phrase: string): void {
    const misses = this.sessions.get(sessionId);
    if (misses) misses.phrase = phrase;
  }

  /** An understood recording or a typed message: the next miss is the first again. */
  reset(sessionId: string): void {
    this.sessions.delete(sessionId);
  }
}
