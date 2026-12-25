import { TurnPipeline } from '../src/turns/turn-pipeline';
import { newTurnContext, TurnStep } from '../src/turns/turn-step';
import type { TurnContext } from '../src/turns/turn-step';

// T025 (feature 003, US1): the Chain of Responsibility that runs a turn.

class RecordingStep extends TurnStep {
  constructor(
    readonly name: string,
    private readonly log: string[],
    private readonly behaviour: 'pass' | 'throw' | 'stop' = 'pass',
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    this.log.push(this.name);
    context.replyText += this.name;
    if (this.behaviour === 'throw') throw new Error(`${this.name} failed`);
    if (this.behaviour === 'stop') return;
    await next();
    this.log.push(`after ${this.name}`);
  }
}

function context(): TurnContext {
  return newTurnContext({
    session: {
      id: 's',
      userId: 'u',
      mode: 'free',
      status: 'open',
      cefrLevel: 'B1',
      promptVersion: 'free@1',
      startedAt: new Date(),
      endedAt: null,
      durationSec: null,
      turnCount: 2,
      topicId: null,
      topicSnapshot: null,
      imageTheme: null,
      plan: null,
      weaknessFocus: null,
    },
    body: { text: 'hi' },
    signal: new AbortController().signal,
    emit: {
      transcript: jest.fn(),
      accepted: jest.fn(),
      delta: jest.fn(),
      sentence: jest.fn(),
      audio: jest.fn(),
      repeat: jest.fn(),
      vocab: jest.fn(),
      corrections: jest.fn(),
      videos: jest.fn(),
      images: jest.fn(),
      mc: jest.fn(),
      ended: jest.fn(),
      done: jest.fn(),
    },
  });
}

describe('TurnPipeline', () => {
  it('runs the steps in order, passing the same context through', async () => {
    const log: string[] = [];
    const ctx = context();
    const pipeline = new TurnPipeline([
      new RecordingStep('a', log),
      new RecordingStep('b', log),
      new RecordingStep('c', log),
    ]);
    await pipeline.run(ctx);
    expect(pipeline.stepNames).toEqual(['a', 'b', 'c']);
    expect(log).toEqual(['a', 'b', 'c', 'after c', 'after b', 'after a']);
    expect(ctx.replyText).toBe('abc');
    expect(ctx.turnCount).toBe(2);
  });

  it('stops the chain when a step throws, and rethrows', async () => {
    const log: string[] = [];
    const pipeline = new TurnPipeline([
      new RecordingStep('a', log),
      new RecordingStep('b', log, 'throw'),
      new RecordingStep('c', log),
    ]);
    await expect(pipeline.run(context())).rejects.toThrow('b failed');
    expect(log).toEqual(['a', 'b']);
  });

  it('stops the chain when a step does not call next', async () => {
    const log: string[] = [];
    await new TurnPipeline([new RecordingStep('a', log, 'stop'), new RecordingStep('b', log)]).run(
      context(),
    );
    expect(log).toEqual(['a']);
  });
});
