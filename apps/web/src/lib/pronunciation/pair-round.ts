/**
 * "Hear and choose" (feature 008, US6): the state of one visit, as pure functions with no imports
 * so `node --test` can load them. Nothing here is stored: leaving the page drops the round, and
 * the service never learns what was played or answered (spec FR-022).
 */
export type Side = 'a' | 'b';

/** What a round needs of a minimal pair. */
export interface RoundPair {
  id: string;
}

export interface Turn<P extends RoundPair = RoundPair> {
  pair: P;
  /** Which word of the pair is played. */
  played: Side;
  answered: Side | null;
}

export interface Round<P extends RoundPair = RoundPair> {
  turn: Turn<P>;
  /** Answers given this visit, and how many were right. */
  answered: number;
  right: number;
}

/** `random()` gives a number in [0, 1), like Math.random. */
export type Random = () => number;

/**
 * A pair for the next turn: never the one just played when the group has several, and a random
 * word of it to play.
 */
export function pickTurn<P extends RoundPair>(
  pairs: readonly P[],
  previousId: string | null,
  random: Random = Math.random,
): Turn<P> | null {
  if (pairs.length === 0) return null;
  const others = pairs.length > 1 ? pairs.filter((pair) => pair.id !== previousId) : pairs;
  const pair = others[Math.min(others.length - 1, Math.floor(random() * others.length))];
  if (!pair) return null;
  return { pair, played: random() < 0.5 ? 'a' : 'b', answered: null };
}

export function startRound<P extends RoundPair>(
  pairs: readonly P[],
  random: Random = Math.random,
): Round<P> | null {
  const turn = pickTurn(pairs, null, random);
  return turn && { turn, answered: 0, right: 0 };
}

export const isRight = (turn: Turn): boolean => turn.answered === turn.played;

/** The learner's choice. A turn is answered once: a second tap changes nothing. */
export function choose<P extends RoundPair>(round: Round<P>, side: Side): Round<P> {
  if (round.turn.answered !== null) return round;
  const turn = { ...round.turn, answered: side };
  return {
    turn,
    answered: round.answered + 1,
    right: round.right + (isRight(turn) ? 1 : 0),
  };
}

/** The next pair, keeping the count of the visit. */
export function nextTurn<P extends RoundPair>(
  round: Round<P>,
  pairs: readonly P[],
  random: Random = Math.random,
): Round<P> {
  const turn = pickTurn(pairs, round.turn.pair.id, random);
  return turn ? { ...round, turn } : round;
}
