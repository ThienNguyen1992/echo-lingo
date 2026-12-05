import { TurnStreamEvent } from '@echo-lingo/contracts';

/**
 * Reads a `text/event-stream` body (conversation-svc's turn stream) and yields each event,
 * checked against the shared `TurnStreamEvent` schema. Unknown or malformed events are skipped.
 */
export async function* readTurnStream(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<TurnStreamEvent> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
    // Normalise over the whole buffer: a CRLF may be split between two chunks.
    buffer = (buffer + decoder.decode(chunk, { stream: true })).replace(/\r\n/g, '\n');
    let end = buffer.indexOf('\n\n');
    while (end !== -1) {
      const event = parseBlock(buffer.slice(0, end));
      buffer = buffer.slice(end + 2);
      if (event) yield event;
      end = buffer.indexOf('\n\n');
    }
  }
  const last = parseBlock(buffer);
  if (last) yield last;
}

function parseBlock(block: string): TurnStreamEvent | undefined {
  let name = 'message';
  const data: string[] = [];
  for (const line of block.split('\n')) {
    if (line.startsWith('event:')) name = line.slice(6).trim();
    else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
  }
  if (data.length === 0) return undefined;
  try {
    const parsed = TurnStreamEvent.safeParse({ event: name, data: JSON.parse(data.join('\n')) });
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}
