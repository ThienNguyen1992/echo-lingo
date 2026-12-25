import { IMAGE_THEME_IDS, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { THEME_SUBJECTS } from '../src/images/image-themes';

import { VideoTurns } from './support/video-turns';

// T043 (feature 007, US2): Image talk from the first request to the closing: the opener and its photo,
// the theme choices, no photo, an unknown theme, the steps over a scripted talk, "Sang bước tiếp",
// a recast, a kind pointer, and "another picture" returning to step 1.

describe('Image talk session', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.requests.length = 0;
    v.t.images.calls.length = 0;
    v.t.images.reported.length = 0;
    v.t.images.fetched.length = 0;
    v.t.images.photosPerSubject = 4;
    v.t.images.outcome = undefined;
    v.t.images.contentOutcome = {
      status: 'ok',
      mime: 'image/png',
      data: Uint8Array.from([1, 2, 3]),
    };
  });

  describe('opening', () => {
    it('opens with one photo of the theme, step 1, and saves the theme', async () => {
      const detail = await v.open({ mode: 'image', theme: 'markets' });
      expect(detail.mode).toBe('image');
      expect(detail.imageTheme).toBe('markets');
      expect(detail.openerError).toBeUndefined();
      const [opener] = detail.messages;
      expect(opener?.author).toBe('partner');
      expect(opener?.imageStep).toBe(1);
      expect(opener?.images).toHaveLength(1);
      expect(opener?.images[0]).toMatchObject({ kind: 'stock', provider: 'unsplash', kept: true });
      // The subject is one of the theme's English subjects, and it is the only text sent out.
      expect(v.t.images.calls).toHaveLength(1);
      expect(THEME_SUBJECTS.markets).toContain(v.t.images.calls[0]?.subject);
      // The partner looked at the photo: the opener request carried it, and the line is about it.
      const request_ = v.requests.find((r) => r.purpose === 'opener');
      expect(request_?.pictures).toHaveLength(1);
      expect(request_?.systemInstruction).toContain('## Image talk');
      expect(opener?.content).toContain('I can see a stall with fruit');
      expect(v.t.images.reported).toHaveLength(1);
      expect(JSON.stringify(detail)).not.toContain('api.unsplash.com');
    });

    it('comes back whole after a reload', async () => {
      const opened = await v.open({ mode: 'image', theme: 'food' });
      const res = await request(v.t.app.getHttpServer())
        .get(`/sessions/${opened.id}`)
        .set(USER_ID_HEADER, v.userId)
        .expect(200);
      const detail = SessionDetail.parse(res.body);
      expect(detail.imageTheme).toBe('food');
      expect(detail.messages[0]?.imageStep).toBe(1);
      expect(detail.messages[0]?.images).toEqual(opened.messages[0]?.images);
    });

    it('a surprise is a theme other than the learner’s last Image talk', async () => {
      let last: string | null = (await v.open({ mode: 'image', theme: 'markets' })).imageTheme;
      for (let round = 0; round < 6; round += 1) {
        const next: string | null = (await v.open({ mode: 'image', theme: 'surprise' })).imageTheme;
        expect(next).not.toBe(last);
        expect(IMAGE_THEME_IDS).toContain(next);
        last = next;
      }
    });

    it('"own" shows no stock photo, searches nothing and invites the learner to add one', async () => {
      const detail = await v.open({ mode: 'image', theme: 'own' });
      expect(detail.imageTheme).toBe('own');
      expect(detail.messages[0]?.images).toEqual([]);
      expect(detail.messages[0]?.imageStep).toBe(1);
      expect(detail.messages[0]?.content).toContain('Add a photo of your own');
      expect(v.t.images.calls).toEqual([]);
    });

    it.each([
      ['nothing was found', () => (v.t.images.outcome = { status: 'none' })],
      ['the search is unavailable', () => (v.t.images.outcome = { status: 'unavailable' })],
      ['its allowance is used up', () => (v.t.images.outcome = { status: 'limit' })],
      ['the photo cannot be fetched', () => (v.t.images.contentOutcome = { status: 'gone' })],
      ['the search breaks', () => (v.t.images.failure = new Error('boom'))],
    ])('starts calmly without a photo when %s', async (_name, arrange) => {
      arrange();
      try {
        const detail = await v.open({ mode: 'image', theme: 'travel' });
        expect(detail.openerError).toBeUndefined();
        expect(detail.messages).toHaveLength(1);
        expect(detail.messages[0]?.images).toEqual([]);
        expect(detail.messages[0]?.content).toContain("I couldn't find a good photo");
        expect(detail.messages[0]?.imageStep).toBe(1);
      } finally {
        v.t.images.failure = undefined;
      }
    });

    it('refuses an unknown theme and a missing theme', async () => {
      for (const body of [{ mode: 'image', theme: 'space' }, { mode: 'image' }]) {
        await request(v.t.app.getHttpServer())
          .post('/sessions')
          .set(USER_ID_HEADER, v.userId)
          .send(body)
          .expect(400);
      }
    });

    it('leaves other modes without a theme and without a step', async () => {
      const detail = await v.open({ mode: 'free' });
      expect(detail.imageTheme).toBeNull();
      expect(detail.messages[0]?.imageStep).toBeNull();
      expect(detail.messages[0]?.images).toEqual([]);
      const turn = await v.turn(detail.id, 'Hello there.');
      expect(turn.done.imageStep).toBeNull();
    });
  });

  describe('steps', () => {
    it('go 1, 1, 2, 2, 3, 3, 4 over a talk and stay at 4, and the model is told each step', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const steps: Array<number | null> = [];
      const lines: string[] = [];
      for (let turn = 1; turn <= 7; turn += 1) {
        v.requests.length = 0;
        const result = await v.turn(opened.id, `Answer number ${turn}.`);
        steps.push(result.done.imageStep);
        lines.push(
          /Image talk step \d of 4[^\n]*/.exec(v.requests[0]?.systemInstruction ?? '')?.[0] ?? '',
        );
      }
      expect(steps).toEqual([1, 2, 2, 3, 3, 4, 4]);
      expect(lines).toEqual([
        'Image talk step 1 of 4 (Describe), question 2 of 2',
        'Image talk step 2 of 4 (Guess), question 1 of 2',
        'Image talk step 2 of 4 (Guess), question 2 of 2',
        'Image talk step 3 of 4 (Opinion), question 1 of 2',
        'Image talk step 3 of 4 (Opinion), question 2 of 2',
        'Image talk step 4 of 4 (Closing)',
        'Image talk step 4 of 4 (Closing)',
      ]);
    });

    it('the partner asks what the step says: describe, guess, opinion, closing', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const texts: string[] = [];
      for (let turn = 0; turn < 6; turn += 1) {
        texts.push((await v.turn(opened.id, 'It is a market.')).text);
      }
      expect(texts[0]).toContain('Can you tell me more about the people');
      expect(texts[1]).toContain('What do you think is happening here? What happened just before?');
      expect(texts[3]).toContain('What do you think about this picture?');
      expect(texts[5]).toContain('Would you like another picture');
    });

    it('"Sang bước tiếp" jumps to the next step at once', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const jumped = await v.turn(opened.id, "Let's move on, please.", { advanceStep: true });
      expect(jumped.done.imageStep).toBe(2);
      expect(jumped.text).toContain('What do you think is happening here?');
      const again = await v.turn(opened.id, "Let's move on, please.", { advanceStep: true });
      expect(again.done.imageStep).toBe(3);
    });

    it('a flag in a free talk changes nothing', async () => {
      const id = await v.session();
      const result = await v.turn(id, 'Hello!', { advanceStep: true });
      expect(result.done.imageStep).toBeNull();
    });

    it('a reply that is stopped saves no step and counts for nothing', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const stopped = await v.turn(opened.id, 'trigger:fail_after_text').catch(() => null);
      expect(stopped).toBeNull();
      const res = await request(v.t.app.getHttpServer())
        .get(`/sessions/${opened.id}`)
        .set(USER_ID_HEADER, v.userId)
        .expect(200);
      const detail = SessionDetail.parse(res.body);
      const partner = detail.messages.filter((m) => m.author === 'partner');
      expect(partner.at(-1)?.state).toBe('stopped');
      expect(partner.at(-1)?.imageStep).toBeNull();
      // The next reply is still the second question of step 1.
      const next = await v.turn(opened.id, 'A busy market.');
      expect(next.done.imageStep).toBe(1);
    });
  });

  describe('what the learner says', () => {
    it('a description with a mistake gets the sentence back correctly, inside the question', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const result = await v.turn(opened.id, 'There are many boat and people sell fruit.');
      expect(result.text).toContain('Yes, there are many boats, and people are selling fruit.');
      expect(result.text.trim().endsWith('?')).toBe(true);
    });

    it('something that is not in the picture gets a kind pointer to what is', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const result = await v.turn(opened.id, 'I see a dog.');
      expect(result.text).toContain("I don't see a dog in this picture");
      expect(result.text).toContain('I can see a stall with fruit');
      expect(result.text).not.toMatch(/wrong|incorrect/i);
    });

    it('the picture the model is given on every reply is the one on the page', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      v.requests.length = 0;
      v.t.images.fetched.length = 0;
      await v.turn(opened.id, 'A market.');
      const reply = v.requests.find((r) => r.purpose === 'reply');
      expect(reply?.pictures).toHaveLength(1);
      expect(v.t.images.fetched).toEqual([]);
    });

    it('"another picture" shows a new photo of the same subject and returns to step 1', async () => {
      const opened = await v.open({ mode: 'image', theme: 'markets' });
      const subject = v.t.images.calls[0]?.subject;
      for (let turn = 0; turn < 3; turn += 1) await v.turn(opened.id, 'A busy market.');
      const another = await v.turn(opened.id, 'Could you show me another picture, please?');
      expect(another.names).toContain('images');
      expect(another.done.imageStep).toBe(1);
      expect(another.done.images).toHaveLength(1);
      expect(v.t.images.calls.at(-1)?.subject).toBe(subject);
      expect(another.done.images[0]).not.toEqual(opened.messages[0]?.images[0]);
      const next = await v.turn(opened.id, 'A fruit stall.');
      expect(next.done.imageStep).toBe(1);
    });

    it('without a photo, the partner says it has none and the step stays 1', async () => {
      v.t.images.outcome = { status: 'none' };
      const opened = await v.open({ mode: 'image', theme: 'travel' });
      const result = await v.turn(opened.id, 'OK.');
      expect(result.text).toContain("I don't have a picture for us right now");
      expect(result.done.imageStep).toBe(1);
      expect(result.names).not.toContain('images');
    });
  });
});
