import { NO_IMAGE_STATE } from '../src/images/image-state';
import { FreeTalkMode } from '../src/modes/free-talk.mode';
import { ImageTalkMode, STEP_LINE } from '../src/modes/image-talk.mode';
import { LibraryTopicMode } from '../src/modes/library-topic.mode';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { OwnTopicMode } from '../src/modes/own-topic.mode';
import { PromptBuilder } from '../src/prompts/prompt-builder';
import { PromptBundle } from '../src/prompts/prompt-bundle';

// T042 (feature 007, US2): what the Image talk mode tells the model in each step and at each level.

const mode = new ImageTalkMode();
const bundle = PromptBundle.load();

const step = (level: 'A1' | 'B2', stepNumber: 1 | 2 | 3 | 4, question = 1) =>
  mode
    .instructions({ level, hasPicture: true, imageStep: { step: stepNumber, question } })
    .join('\n');

describe('ImageTalkMode', () => {
  it('is the image mode, opens with a picture and uses steps; the other modes do neither', () => {
    expect(mode.mode).toBe('image');
    expect(mode.promptParts).toEqual(['image-talk']);
    expect(mode.opensWithPicture).toBe(true);
    expect(mode.usesImageSteps).toBe(true);
    for (const other of [new FreeTalkMode(), new LibraryTopicMode(), new OwnTopicMode()]) {
      expect(other.opensWithPicture).toBe(false);
      expect(other.usesImageSteps).toBe(false);
    }
  });

  it('is registered and available', () => {
    const registry = new ConversationModeRegistry([new FreeTalkMode(), mode]);
    expect(registry.get('image')).toBe(mode);
  });

  it('states the step and the question in a line the tests and the fake can read', () => {
    expect(STEP_LINE.exec(step('B2', 2, 2))?.slice(1)).toEqual(['2']);
    expect(step('B2', 2, 2)).toContain('Image talk step 2 of 4 (Guess), question 2 of 2');
    expect(step('B2', 4)).toContain('Image talk step 4 of 4 (Closing)');
  });

  it('describe asks what is visible; guess asks what is happening and what happened before', () => {
    expect(step('A1', 1)).toMatch(/what the learner can see/i);
    expect(step('B2', 2)).toMatch(/what the learner thinks is happening/i);
    expect(step('B2', 2)).toMatch(/just before/i);
    expect(step('A1', 2)).toMatch(/what is happening/i);
    expect(step('A1', 2)).toMatch(/just before/i);
  });

  it('opinion asks what they think and for a similar experience; closing closes warmly and offers more', () => {
    expect(step('B2', 3)).toMatch(/similar experience/i);
    expect(step('A1', 3)).toMatch(/seen something like it/i);
    expect(step('B2', 4)).toMatch(/warmly/i);
    expect(step('B2', 4)).toMatch(/another picture or the end/i);
    expect(step('A1', 4)).toMatch(/another picture or to stop/i);
  });

  it('is short and concrete for A1 and A2, with reasons and comparisons for B1 and above', () => {
    expect(step('A1', 1)).toMatch(/short, easy question/i);
    expect(step('A1', 2)).toMatch(/short and concrete/i);
    expect(step('B2', 1)).toMatch(/details/i);
    expect(step('B2', 2)).toMatch(/reason/i);
    expect(step('B2', 3)).toMatch(/reason or a comparison/i);
    expect(
      mode.instructions({ level: 'A2', hasPicture: true, imageStep: { step: 2, question: 1 } })[0],
    ).toBe(step('A1', 2));
    expect(
      mode.instructions({ level: 'C1', hasPicture: true, imageStep: { step: 2, question: 1 } })[0],
    ).toBe(step('B2', 2));
  });

  it('asks for one question and nothing that is not in the picture', () => {
    const opener = mode.openingInstruction({ level: 'B1', opener: 'picture' });
    expect(opener).toMatch(/really visible in the attached picture/i);
    expect(opener).toMatch(/Name one thing you can see in the question/);
    expect(opener).toMatch(/One question only/);
    expect(opener).toMatch(/not in the picture/i);
  });

  it('with no picture it says so and never asks about one', () => {
    const none = mode.openingInstruction({ level: 'B1', opener: 'none' });
    expect(none).toMatch(/No picture could be found/);
    expect(none).toMatch(/another theme/i);
    expect(none).toMatch(/Never mention any photo service/i);
    expect(none).toMatch(/Do not describe any picture/);
    expect(
      mode.instructions({ level: 'B1', hasPicture: false, imageStep: { step: 2, question: 1 } })[0],
    ).toMatch(/No picture is in front of the learner/);
    const own = mode.openingInstruction({ level: 'B1', opener: 'own' });
    expect(own).toMatch(/photo of their own/);
    expect(mode.instructions({ level: 'B1', opener: 'own' })).toEqual([]);
    expect(mode.instructions({ level: 'B1', opener: 'none' })).toEqual([]);
  });

  it('in the whole instruction, the prompt part and the step come after the shared rules', () => {
    const text = PromptBuilder.standard(bundle, 'B1', mode, {
      level: 'B1',
      hasPicture: true,
      imageStep: { step: 3, question: 1 },
    });
    expect(text.indexOf('## Image talk')).toBeGreaterThan(text.indexOf('How to speak at B1'));
    expect(text.indexOf('Image talk step 3 of 4')).toBeGreaterThan(text.indexOf('## Image talk'));
    expect(text).toMatch(/never say a step number/i);
  });

  it('adds the cannot-see warning when the picture could not be loaded', () => {
    const picture = {
      state: {
        shownRecently: true,
        lastSubject: 'fruit market',
        current: [{ subject: 'fruit market' } as never],
        upload: null,
      },
      cannotSee: true,
    };
    const text = PromptBuilder.standard(
      bundle,
      'B1',
      mode,
      { level: 'B1', hasPicture: true },
      undefined,
      picture,
    );
    expect(text).toMatch(/You cannot see these pictures right now/);
    const clean = PromptBuilder.standard(bundle, 'B1', mode, { level: 'B1' }, undefined, {
      state: NO_IMAGE_STATE,
      cannotSee: false,
    });
    expect(clean).not.toMatch(/You cannot see these pictures right now/);
  });
});
