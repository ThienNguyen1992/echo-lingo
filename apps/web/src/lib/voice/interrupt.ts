/**
 * T071: cutting in while the partner speaks (FR-018). Pressing the speak button (or Space) stops
 * the sound at once, tells the server to stop the reply (`turn:cancel`) and starts the recording;
 * the recording is sent only after the server has closed the reply (`reply:done`), because the
 * server takes one reply per conversation at a time. Plain TypeScript with no imports, so
 * `node --test` can load it.
 */

/** How long a recording waits for the stopped reply to be closed before it is dropped. */
export const INTERRUPT_WAIT_MS = 2000;

export interface InterruptPorts {
  /** A reply is being written or spoken right now. */
  isReplying(): boolean;
  /** Stops the sound and drops what is queued (`AudioQueuePlayer.stop`). */
  silence(): void;
  /** Asks the server to stop the reply (`turn:cancel`). */
  cancel(): void;
}

/**
 * The speak button was pressed. When a reply is running it is silenced and cancelled; returns
 * true in that case (the learner cut in), false when there was nothing to interrupt.
 */
export function interruptReply({ isReplying, silence, cancel }: InterruptPorts): boolean {
  if (!isReplying()) return false;
  silence(); // before the server confirms: the sound stops within 0.5 s (SC-004)
  cancel();
  return true;
}

export interface ReplyWatch {
  /** The reply has ended (the server sent `reply:done`, or an error). */
  isDone(): boolean;
  /** Calls the listener on every change of the conversation; returns the way to stop listening. */
  subscribe(listener: () => void): () => void;
}

/** Resolves true as soon as the reply has ended, false when it has not after `timeoutMs`. */
export function waitForReplyDone(
  { isDone, subscribe }: ReplyWatch,
  timeoutMs: number = INTERRUPT_WAIT_MS,
): Promise<boolean> {
  if (isDone()) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => finish(false), timeoutMs);
    const unsubscribe = subscribe(() => {
      if (isDone()) finish(true);
    });
    function finish(done: boolean): void {
      clearTimeout(timer);
      unsubscribe();
      resolve(done);
    }
  });
}

/**
 * The recording is ready. Sends it at once when no reply runs; otherwise waits (at most
 * `timeoutMs`) for the stopped reply to end first. Returns 'busy' when it did not end in time:
 * the recording is dropped and the screen says the partner is still answering.
 */
export async function sendAfterInterrupt(
  watch: ReplyWatch,
  send: () => void,
  timeoutMs: number = INTERRUPT_WAIT_MS,
): Promise<'sent' | 'busy'> {
  if (!(await waitForReplyDone(watch, timeoutMs))) return 'busy';
  send();
  return 'sent';
}
