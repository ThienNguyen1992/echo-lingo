import { readTurnStream } from '../src/conversation/sse-reader';

// T033 (feature 003): the gateway's reader of conversation-svc's turn stream.

const MESSAGE = {
  id: '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e12',
  seq: 3,
  author: 'partner',
  content: 'Nice! What else?',
  state: 'complete',
  createdAt: '2026-12-05T08:00:00.000Z',
};

/** A body delivered in arbitrary pieces, as the network would. */
function streamOf(text: string, pieceSize: number): ReadableStream<Uint8Array> {
  const bytes = new TextEncoder().encode(text);
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += pieceSize) {
        controller.enqueue(bytes.slice(i, i + pieceSize));
      }
      controller.close();
    },
  });
}

async function all(body: ReadableStream<Uint8Array>) {
  const events = [];
  for await (const event of readTurnStream(body)) events.push(event);
  return events;
}

describe('readTurnStream', () => {
  const text =
    'event: delta\ndata: {"text":"Nice! "}\n\n' +
    'event: delta\r\ndata: {"text":"What else?"}\r\n\r\n' +
    `event: done\ndata: ${JSON.stringify({ message: MESSAGE, turnCount: 1 })}\n\n`;

  it.each([1, 7, 1000])('yields typed events whatever the chunk size (%i bytes)', async (size) => {
    const events = await all(streamOf(text, size));
    expect(events.map((e) => e.event)).toEqual(['delta', 'delta', 'done']);
    expect(events[1]).toEqual({ event: 'delta', data: { text: 'What else?' } });
  });

  it('skips unknown, malformed and data-less blocks', async () => {
    const events = await all(
      streamOf(
        'event: ping\ndata: {}\n\n' +
          'event: delta\ndata: {not json\n\n' +
          ': comment only\n\n' +
          'event: error\ndata: {"code":"LLM_BLOCKED","message":"no"}',
        5,
      ),
    );
    expect(events).toEqual([{ event: 'error', data: { code: 'LLM_BLOCKED', message: 'no' } }]);
  });
});
