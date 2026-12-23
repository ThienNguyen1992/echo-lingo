import type { LlmRequest } from './llm-provider';

/**
 * Scripted answers of the fake structured model for `memory_facts` (feature 016): it finds a few fixed
 * sentence shapes, so tests, CI and local runs without a key remember the same things every time.
 */
const SHAPES: readonly { pattern: RegExp; kind: string; text: (rest: string) => string }[] = [
  { pattern: /\bi (?:like|love|enjoy) ([^.!?]+)/i, kind: 'interest', text: (r) => `Likes ${r}` },
  { pattern: /\bi(?: am|'m) studying ([^.!?]+)/i, kind: 'work_study', text: (r) => `Studies ${r}` },
  { pattern: /\bi want to ([^.!?]+)/i, kind: 'goal', text: (r) => `Wants to ${r}` },
  { pattern: /\bi have a (cat[^.!?]*|sister[^.!?]*)/i, kind: 'person', text: (r) => `Has a ${r}` },
];

/** A line of `PromptBuilder.memories`; the first word, a verb like "Likes", is no subject. */
const REMEMBERED = /^- "(\S+ (.+))" \(said on [\d-]+\)$/gm;
const WORDS = /\p{L}{3,}/gu;

/**
 * What the scripted partner says about a memory it was given, or null: in an opener the one listed, in a
 * reply one that shares a word with the learner's message.
 */
export function fakeRecall(
  { purpose, systemInstruction }: LlmRequest,
  last: string,
): string | null {
  const said = new Set(last.match(WORDS));
  const fits = (subject: string) =>
    subject
      .toLowerCase()
      .match(WORDS)
      ?.some((w) => said.has(w));
  const memory = [...systemInstruction.matchAll(REMEMBERED)].find(
    ([, , subject = '']) => purpose === 'opener' || fits(subject),
  )?.[1];
  return memory ? `You told me before: ${memory}. How is that going?` : null;
}

export function fakeMemoryFacts(input: string): unknown {
  const [remembered = '', messages = ''] = input.split('LEARNER MESSAGES');
  const facts = [...messages.matchAll(/^(\d+)\. (.*)$/gm)].flatMap(([, number, said = '']) =>
    SHAPES.flatMap(({ pattern, kind, text }) => {
      const rest = pattern.exec(said)?.[1]?.trim();
      if (!rest) return [];
      const fact = text(rest);
      const known = [...remembered.matchAll(/^(\d+)\. (.*)$/gm)].find(([, , old]) => old === fact);
      return {
        text: fact,
        kind,
        message: Number(number),
        sensitive: false,
        action: known ? 'repeat' : 'new',
        existing: known ? Number(known[1]) : null,
      };
    }),
  );
  return { facts };
}
