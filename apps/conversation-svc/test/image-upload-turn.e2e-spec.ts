import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { IMAGE_ERROR_CODES, UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';

import { PictureMemory } from '../src/images/picture-memory';
import { FAKE_TRIGGERS } from '../src/llm/fake-llm.provider';

import { postTurn } from './support/sse';
import { VideoTurns } from './support/video-turns';

// T054 (feature 007, US4): a turn that carries the learner's own photo, from the multipart call to the
// partner's reply, in free talk and in an Image talk; refusals send nothing to the model.

const fixture = (name: string): Uint8Array =>
  new Uint8Array(readFileSync(join(__dirname, 'fixtures', 'images', name)));

describe('Photo turn', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.requests.length = 0;
  });

  const names = (events: { event: string }[]) => events.map((e) => e.event);

  it('saves the learner message with its caption and a bare upload row, and shows it to every tab', async () => {
    const id = await v.session();
    const res = await v.upload(id, fixture('small.png'), { text: 'This is my dog, Bim.' });
    expect(res.status).toBe(200);
    const accepted = res.events.find((e) => e.event === 'accepted');
    if (accepted?.event !== 'accepted') throw new Error('no accepted event');
    const message = accepted.data.learnerMessage;
    expect(message.content).toBe('This is my dog, Bim.');
    expect(message.images).toEqual([{ id: expect.any(String), kind: 'upload', kept: false }]);
    const rows = v.t.store.images.filter((row) => row.messageId === message.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      kind: 'upload',
      position: 0,
      provider: null,
      providerImageId: null,
      url: null,
      thumbUrl: null,
      width: null,
      height: null,
      alt: null,
      photographer: null,
      photographerUrl: null,
      pageUrl: null,
      subject: null,
      reportUrl: null,
    });
    expect(rows[0]?.id).toBe(message.images[0]?.id);
  });

  it('holds the placeholder line when there is no caption', async () => {
    const id = await v.session();
    const res = await v.upload(id, fixture('small.jpg'));
    const accepted = res.events.find((e) => e.event === 'accepted');
    if (accepted?.event !== 'accepted') throw new Error('no accepted event');
    expect(accepted.data.learnerMessage.content).toBe(UPLOAD_PLACEHOLDER);
  });

  it('gives the model the re-encoded photo, not the file that was sent', async () => {
    const id = await v.session();
    const original = fixture('with-gps.jpg');
    await v.upload(id, original, { text: 'Look at this.' });
    const sent = v.requests.at(-1)?.pictures;
    expect(sent).toHaveLength(1);
    const picture = sent?.[0];
    if (!picture) throw new Error('the model was given no picture');
    const bytes = Buffer.from(picture.data);
    expect(picture.mime).toBe('image/jpeg');
    expect(picture.label).toContain("the learner's own photo");
    expect([bytes[0], bytes[1]]).toEqual([0xff, 0xd8]);
    expect(bytes.includes(Buffer.from('Exif'))).toBe(false);
    expect(bytes.equals(Buffer.from(original))).toBe(false);
    expect(v.lastInstruction()).toContain('The learner shared a photo of their own');
    expect(v.lastInstruction()).toContain('You can see the photo as an attached image');
  });

  it('answers about the photo in free talk, with no steps', async () => {
    const id = await v.session();
    const res = await v.upload(id, fixture('small.jpg'));
    expect(names(res.events)).toEqual(expect.arrayContaining(['accepted', 'delta', 'done']));
    expect(res.text).toContain('I can see');
    const done = res.events.at(-1);
    if (done?.event !== 'done') throw new Error('no done');
    expect(done.data.message.imageStep).toBeNull();
    expect(v.lastInstruction()).not.toContain('## Image talk');
  });

  it('answers in an Image talk through the three steps, starting at step 1', async () => {
    const opened = await v.open({ mode: 'image', theme: 'own' });
    expect(opened.messages[0]?.images).toEqual([]);
    const first = await v.upload(opened.id, fixture('small.jpg'), { text: 'My trip to Da Lat.' });
    expect(v.lastInstruction()).toMatch(/Image talk step 1 of 4 \(\w+\), question 1 of 2/);
    const stepOf = (events: typeof first.events) => {
      const done = events.at(-1);
      return done?.event === 'done' ? done.data.message.imageStep : null;
    };
    const steps = [stepOf(first.events)];
    for (const text of ['A lake.', 'Trees.', 'A boat.', 'I think it is calm.', 'Yes.', 'Maybe.']) {
      steps.push((await v.turn(opened.id, text)).done.imageStep);
    }
    expect(steps).toEqual([1, 1, 2, 2, 3, 3, 4]);
  });

  it('keeps the learner message when the model fails, like any other turn', async () => {
    const id = await v.session();
    const res = await v.upload(id, fixture('small.jpg'), { text: FAKE_TRIGGERS.UNAVAILABLE });
    expect(names(res.events)).toContain('accepted');
    expect(names(res.events).at(-1)).toBe('error');
    expect(v.t.store.messagesOf(id).filter((m) => m.author === 'learner')).toHaveLength(1);
  });

  describe('refusals', () => {
    it.each([
      ['a text file with a jpg name', 'text-renamed.jpg', 415, IMAGE_ERROR_CODES.IMAGE_UNSUPPORTED],
      ['a truncated jpg', 'truncated.jpg', 422, IMAGE_ERROR_CODES.IMAGE_UNREADABLE],
    ])('%s sends nothing to the model and stores nothing', async (_name, file, status, code) => {
      const id = await v.session();
      const res = await v.upload(id, fixture(file), { text: 'Look' });
      expect(res.status).toBe(status);
      expect(res.json?.code).toBe(code);
      expect(v.requests.filter((r) => r.purpose === 'reply')).toHaveLength(0);
      expect(v.t.store.messagesOf(id).filter((m) => m.author === 'learner')).toHaveLength(0);
      expect(v.t.app.get(PictureMemory).get(id, 'x')).toBeUndefined();
    });

    it('refuses more than 5 MB as too large', async () => {
      const id = await v.session();
      const res = await v.upload(id, new Uint8Array(5 * 1024 * 1024 + 10));
      expect(res.status).toBe(413);
      expect(res.json?.code).toBe(IMAGE_ERROR_CODES.IMAGE_TOO_LARGE);
      expect(v.requests.filter((r) => r.purpose === 'reply')).toHaveLength(0);
    });

    it('refuses a caption over 1,000 characters', async () => {
      const id = await v.session();
      const res = await v.upload(id, fixture('small.jpg'), { text: 'a'.repeat(1001) });
      expect(res.status).toBe(400);
      expect(v.requests.filter((r) => r.purpose === 'reply')).toHaveLength(0);
    });

    it('refuses a photo sent while a reply runs, without decoding it', async () => {
      const id = await v.session();
      const slow = new AbortController(); // the whole slow reply takes most of Jest's 5 s
      await postTurn(v.baseUrl, v.userId, id, { text: FAKE_TRIGGERS.SLOW }, slow.signal);
      const res = await v.upload(id, fixture('small.jpg'));
      expect(res.status).toBe(409);
      expect(res.json?.code).toBe('REPLY_IN_PROGRESS');
      slow.abort();
    });

    it('does not let another learner add a photo to the conversation', async () => {
      const id = await v.session();
      const res = await v.upload(
        id,
        fixture('small.jpg'),
        {},
        '00000000-0000-4000-8000-000000000001',
      );
      expect(res.status).toBe(404);
    });

    it('refuses a photo for an ended conversation', async () => {
      const id = await v.session();
      await fetch(`${v.baseUrl}/sessions/${id}/end`, {
        method: 'POST',
        headers: { 'x-user-id': v.userId },
      });
      const res = await v.upload(id, fixture('small.jpg'));
      expect(res.status).toBe(409);
      expect(res.json?.code).toBe('SESSION_ENDED');
    });
  });

  it('replies as text only when voice is off, and speaks otherwise (parity with a typed turn)', async () => {
    const id = await v.session();
    const quiet = await v.upload(id, fixture('small.jpg'), { voice: false });
    expect(names(quiet.events)).not.toContain('audio');
    const spoken = await v.upload(id, fixture('small.jpg'), { voice: true });
    const typed = await v.turn(id, 'Hello there');
    expect(names(spoken.events).includes('audio')).toBe(typed.names.includes('audio'));
  });

  it('forgets the photo when the model is asked again after it left the memory', async () => {
    const opened = await v.open({ mode: 'free' });
    await v.upload(opened.id, fixture('small.jpg'), { text: 'My cat.' });
    v.t.app.get(PictureMemory).forgetSession(opened.id);
    await v.turn(opened.id, 'What colour is it?');
    expect(v.lastInstruction()).toContain('You cannot see that photo any more');
    expect(v.requests.at(-1)?.pictures).toBeUndefined();
  });
});
