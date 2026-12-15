/**
 * "Model, me, model" (feature 008, FR-010): plays clips one after another and can be stopped at
 * any moment. The sound itself is injected (`PlayOne`), so the order and the stop rule are tested
 * with no browser. No imports, so `node --test` can load it.
 */
export type PlayOne = (url: string, signal: AbortSignal) => Promise<void>;
export type SequenceEnd = 'done' | 'stopped';

export function isAbort(error: unknown): boolean {
  return (error as { name?: unknown } | null)?.name === 'AbortError';
}

export async function playInOrder(
  urls: readonly string[],
  play: PlayOne,
  signal: AbortSignal,
  onStep: (index: number) => void = () => undefined,
): Promise<SequenceEnd> {
  for (const [index, url] of urls.entries()) {
    if (signal.aborted) return 'stopped';
    onStep(index);
    try {
      await play(url, signal);
    } catch (error) {
      if (isAbort(error) || signal.aborted) return 'stopped';
      throw error;
    }
  }
  return signal.aborted ? 'stopped' : 'done';
}

export const AB_STEPS = ['Bản mẫu', 'Bạn', 'Bản mẫu'] as const;
