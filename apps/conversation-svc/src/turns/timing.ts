/**
 * The stages of a spoken turn that feature 004 measures (FR-029, success criteria SC-001/SC-002), and how
 * long the search for memories took (feature 016, FR-011).
 */
export const STAGES = ['sttMs', 'recallMs', 'firstTokenMs', 'firstAudioMs', 'totalMs'] as const;
export type Stage = (typeof STAGES)[number];

export type Timings = Partial<Record<Stage, number>>;

/**
 * Milliseconds from the start of a turn to each stage, first mark wins. Only numbers are kept:
 * never audio or text (FR-028), so the line is safe to log with the request id.
 */
export class StageTimer {
  private readonly marks = new Map<Stage, number>();

  constructor(
    private readonly now: () => number = () => performance.now(),
    private readonly startedAt: number = now(),
  ) {}

  /** Records the time of `stage` since the start; the first call wins, later ones are ignored. */
  mark(stage: Stage): void {
    if (!this.marks.has(stage))
      this.marks.set(stage, Math.max(0, Math.round(this.now() - this.startedAt)));
  }

  /** Records `stage` with a duration measured elsewhere (e.g. a service reported it). */
  set(stage: Stage, ms: number): void {
    if (!this.marks.has(stage)) this.marks.set(stage, Math.max(0, Math.round(ms)));
  }

  /** True when `stage` was recorded. */
  has(stage: Stage): boolean {
    return this.marks.has(stage);
  }

  timings(): Timings {
    return Object.fromEntries(
      STAGES.filter((s) => this.marks.has(s)).map((s) => [s, this.marks.get(s)]),
    );
  }

  /** `sttMs=812 firstTokenMs=1430 …` — the stages seen so far, in a fixed order. */
  toLogLine(): string {
    return STAGES.filter((s) => this.marks.has(s))
      .map((s) => `${s}=${this.marks.get(s)}`)
      .join(' ');
  }
}
