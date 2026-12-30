import type { LlmEvent } from '../../llm/llm-provider';
import { SentenceChunker } from '../../speech/sentence-chunker';

const QUESTION = /\?["'”’)]*$/;

/**
 * The same reply without the question at its end, for a reply that should leave the floor to the learner:
 * a small model asks one whatever it is told. The text comes sentence by sentence; a question waits until
 * another sentence follows it. A reply that is only questions, or that called a tool ("Shall I find a
 * video?"), keeps them.
 */
export async function* withoutLastQuestion(
  events: AsyncIterable<LlmEvent>,
): AsyncGenerator<LlmEvent> {
  const chunker = new SentenceChunker();
  let waiting: string[] = [];
  let said = false;
  let called = false;
  const release = (): LlmEvent => {
    const text = `${said ? ' ' : ''}${waiting.join(' ')}`;
    said = true;
    waiting = [];
    return { type: 'text', text };
  };
  function* take(sentences: string[]): Generator<LlmEvent> {
    for (const sentence of sentences) {
      waiting.push(sentence);
      if (!QUESTION.test(sentence)) yield release();
    }
  }
  for await (const event of events) {
    if (event.type === 'text') {
      yield* take(chunker.push(event.text));
      continue;
    }
    if (event.type === 'tool_call') called = true;
    yield* take(chunker.flush());
    if (waiting.length > 0 && (called || !said)) yield release();
    yield event;
  }
}
