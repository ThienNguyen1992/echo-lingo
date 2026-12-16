/**
 * Text that came from outside (a video title, a channel, a description) as quoted data for the
 * model: quote marks and line breaks removed so it cannot end its own quote or start a line of
 * instructions, and cut to `max` characters (FR-026).
 */
export function quoteData(text: string, max = 300): string {
  const clean = text.replaceAll('"', '').replaceAll(/\s+/g, ' ').trim().slice(0, max);
  return `"${clean}"`;
}
