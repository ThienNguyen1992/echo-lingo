/**
 * T077: one playback at a time (FR-019). Every replay (or spoken reply) takes a `ReplayRun`;
 * starting a new one, or cancelling, ends the older one: its request is aborted and whatever of
 * it is still arriving is ignored, so only the newest replay is heard. Plain TypeScript with no
 * imports, so `node --test` can load it.
 */
export interface ReplayRun {
  /** Aborted when a newer replay starts or the playback is cancelled. */
  readonly signal: AbortSignal;
  /** False once a newer replay started or the playback was cancelled. */
  current(): boolean;
}

export interface ReplayGuard {
  /** Starts a replay and ends the one before it. */
  begin(): ReplayRun;
  /** Ends the running replay, if any (Stop, a new turn, leaving the screen). */
  cancel(): void;
}

export function createReplayGuard(): ReplayGuard {
  let active: AbortController | null = null;
  return {
    begin() {
      active?.abort();
      const controller = new AbortController();
      active = controller;
      return {
        signal: controller.signal,
        current: () => active === controller && !controller.signal.aborted,
      };
    },
    cancel() {
      active?.abort();
      active = null;
    },
  };
}
