import type { Logger } from '@nestjs/common';

/** FR-022: a message has two of these look-ups, so a card waits at most 0.3 second longer. */
const LOOKUP_TIMEOUT_MS = 150;

/** `lookup`, or `fallback` when it fails or is late (feature 016, research R9). Logs the kind only. */
export async function withoutDelay<T>(
  lookup: Promise<T>,
  fallback: T,
  logger: Logger,
  { limitMs = LOOKUP_TIMEOUT_MS, lost = 'no earlier mistake this turn' } = {},
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      lookup,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new DOMException('late', 'TimeoutError')), limitMs);
      }),
    ]);
  } catch (error) {
    logger.warn(`${lost}: ${error instanceof Error ? error.name : 'error'}`);
    return fallback;
  } finally {
    clearTimeout(timer);
  }
}
