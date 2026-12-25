import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ImageTalkMode } from '../src/modes/image-talk.mode';
import { LibraryTopicMode } from '../src/modes/library-topic.mode';
import { OwnTopicMode } from '../src/modes/own-topic.mode';

// T027, T031 (feature 016): where memory is used (FR-004), and the opener that uses one (FR-009).

const memory = { id: 'm1', text: 'Has a cat called Miu', lastSeenAt: new Date('2026-12-01') };

describe('memory by mode', () => {
  it.each([
    [new FreeTalkMode(), true],
    [new ImageTalkMode(), true],
    [new LibraryTopicMode(), false],
    [new OwnTopicMode(), false],
  ])('%o uses memory: %s', (mode, uses) => {
    expect(mode.usesMemory).toBe(uses);
  });

  it('opens a free talk as before without a memory, and asks about the memory with one', () => {
    const mode = new FreeTalkMode();
    const before =
      'Start the conversation now with a short, friendly greeting for a B1 learner. ' +
      'Introduce yourself in one sentence and end with one easy question about their day.';
    expect(mode.openingInstruction({ level: 'B1' })).toBe(before);
    expect(mode.openingInstruction({ level: 'B1', memories: [] })).toBe(before);
    const with1 = mode.openingInstruction({ level: 'B1', memories: [memory] });
    expect(with1).toContain('the thing listed that the learner told you before');
    expect(with1).not.toContain('their day');
  });
});
