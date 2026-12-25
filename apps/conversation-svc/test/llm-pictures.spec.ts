import { FakeLlmProvider } from '../src/llm/fake-llm.provider';
import { FAKE_LOOK, FAKE_NO_PICTURE, seenIn } from '../src/llm/fake-pictures';
import { collectText } from '../src/llm/llm-provider';
import type { LlmPicture, LlmRequest } from '../src/llm/llm-provider';

// T022 (feature 007, FR-021): the fake partner looks at a picture only when it was given one.
const signal = new AbortController().signal;
const picture = (label: string): LlmPicture => ({
  label,
  mime: 'image/png',
  data: Uint8Array.from([1, 2, 3]),
});
const ask = (pictures?: LlmPicture[]): LlmRequest => ({
  purpose: 'reply',
  systemInstruction: 'test',
  history: [{ role: 'learner', text: `What can you see? ${FAKE_LOOK}` }],
  ...(pictures ? { pictures } : {}),
});

describe('FakeLlmProvider pictures', () => {
  it('names one visible thing of the picture it was given', async () => {
    const fake = new FakeLlmProvider();
    const text = await collectText(fake.streamChat(ask([picture('Picture 1: a market')]), signal));
    expect(text).toContain(seenIn(picture('market')));
    expect(text).toContain('fruit');
  });

  it('says it cannot see a picture when none was given', async () => {
    const fake = new FakeLlmProvider();
    expect(await collectText(fake.streamChat(ask(), signal))).toBe(FAKE_NO_PICTURE);
    expect(await collectText(fake.streamChat(ask([]), signal))).toBe(FAKE_NO_PICTURE);
  });

  it('names a plain thing for a picture it has no word for', () => {
    expect(seenIn(picture('Picture 1: something else'))).toContain('one clear thing');
  });

  it('records what every request was shown, so a test can read it', async () => {
    const fake = new FakeLlmProvider();
    const shown = [picture('Picture 1: beach')];
    await collectText(fake.streamChat(ask(shown), signal));
    await collectText(fake.streamChat(ask(), signal));
    expect(fake.picturesSeen).toEqual([shown, undefined]);
  });

  it('does not look unless asked to, whatever it was given', async () => {
    const fake = new FakeLlmProvider();
    const request: LlmRequest = {
      purpose: 'reply',
      systemInstruction: 'test',
      history: [{ role: 'learner', text: 'Hello there' }],
      pictures: [picture('Picture 1: beach')],
    };
    expect(await collectText(fake.streamChat(request, signal))).not.toContain('I can see');
  });
});
