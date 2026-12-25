import { CEFR_LEVELS, CefrLevel as CefrLevelSchema } from '@echo-lingo/contracts';
import type { CefrLevel as CefrCode } from '@echo-lingo/contracts';

/** Thrown when a string is not one of A1 … C2. */
export class InvalidCefrLevelError extends Error {
  constructor() {
    super(`CEFR level must be one of ${CEFR_LEVELS.join(', ')}`);
    this.name = 'InvalidCefrLevelError';
  }
}

/**
 * Value Object for data-model.md Profile.cefrLevel. The levels are ordered (A1 < … < C2), which
 * later features use to pick how hard the AI partner talks. One shared instance per level
 * (Flyweight), so `===` and `equals` agree.
 */
export class CefrLevel {
  private static readonly all: readonly CefrLevel[] = CEFR_LEVELS.map(
    (code, rank) => new CefrLevel(code, rank),
  );

  private constructor(
    readonly code: CefrCode,
    /** 0 for A1 … 5 for C2. */
    readonly rank: number,
  ) {}

  static parse(raw: string): CefrLevel {
    const result = CefrLevelSchema.safeParse(raw);
    if (!result.success) throw new InvalidCefrLevelError();
    return CefrLevel.of(result.data);
  }

  static of(code: CefrCode): CefrLevel {
    const level = CefrLevel.all[CEFR_LEVELS.indexOf(code)];
    if (!level) throw new InvalidCefrLevelError();
    return level;
  }

  isAtLeast(other: CefrLevel): boolean {
    return this.rank >= other.rank;
  }

  equals(other: CefrLevel): boolean {
    return this.code === other.code;
  }

  toString(): string {
    return this.code;
  }
}
