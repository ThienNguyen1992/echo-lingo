import type { LearnerState } from './learner-state';

/**
 * One kind of reply and when it suits the learner (Strategy, https://refactoring.guru/design-patterns/strategy).
 * How the reply is written stands in the section with the same name of `turn-note.v28.md`.
 */
export interface TalkMove {
  readonly name: string;
  /** Leaves the floor to the learner: a question at its end is taken away. */
  readonly noQuestion?: boolean;
  suits(state: LearnerState): boolean;
}

export const CHAT: TalkMove = { name: 'chat', suits: () => true };

/** For a message in Vietnamese: a small model answers in the language it was spoken to. */
export const VIETNAMESE: TalkMove = { name: 'vietnamese', suits: () => false };

/** For a question about what the learner said before; its note is `told-note`. */
export const TOLD: TalkMove = { name: 'told', suits: () => false };

/** The learner's state asks for these at once; the first that suits is used. */
const NEEDED: readonly TalkMove[] = [
  { name: 'comfort', suits: ({ sad }) => sad },
  { name: 'story', suits: ({ wantsStory }) => wantsStory },
  { name: 'help', suits: ({ stuck }) => stuck },
  // The first reply stays short, so nobody gets a long story after "I'm fine, thanks".
  { name: 'chat', suits: ({ starting }) => starting },
  { name: 'follow', suits: ({ eager }) => eager },
];

/** Nothing special is going on: these take turns, so that a talk is not always praise and a question. */
const IN_TURN: readonly TalkMove[] = [
  // "Do you prefer tea or coffee?" wants an answer: a small model tells its story and forgets it.
  { name: 'story', suits: ({ asks, asksBack }) => !asks || asksBack },
  // After "Yes." a comment without a question would leave the learner stuck.
  { name: 'opinion', noQuestion: true, suits: ({ brief }) => !brief },
  { name: 'short', noQuestion: true, suits: ({ brief, asks }) => !brief && !asks },
  { name: 'imagine', suits: ({ asks }) => !asks },
];

/** When the move whose turn it is does not suit. */
const INSTEAD: readonly TalkMove[] = [{ name: 'answer', suits: ({ asks }) => asks }, CHAT];

/** Every move, for the tests: each needs its section in the prompt. */
export const TALK_MOVES: readonly TalkMove[] = [VIETNAMESE, ...NEEDED, ...IN_TURN, ...INSTEAD];

/**
 * The kind of the next reply. The code chooses it, not the model: asked to "vary", a model still answers
 * every message with praise and a question, and a small one forgets comfort when it is also asked for a story.
 */
export function chooseMove(state: LearnerState, turnCount: number): TalkMove {
  const next = IN_TURN.at((turnCount - 1) % IN_TURN.length) ?? CHAT;
  return [...NEEDED, next, ...INSTEAD].find((move) => move.suits(state)) ?? CHAT;
}
