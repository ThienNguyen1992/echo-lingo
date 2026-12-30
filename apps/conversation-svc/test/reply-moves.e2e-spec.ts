import { randomUUID } from 'node:crypto';

import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import request from 'supertest';

import { LlmProvider } from '../src/llm/llm-provider';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// The note under the learner's message: the level always, a story or an opinion in a free talk only.

describe('the note of a reply', () => {
  let t: TestApp;
  const user = randomUUID();

  beforeAll(async () => {
    t = await createTestApp();
    t.learners.currentLevel = 'A2';
  });
  afterAll(() => t.close());

  const http = () => request(t.app.getHttpServer());
  const start = async (body: object) => {
    const res = await http().post('/sessions').set(USER_ID_HEADER, user).send(body).expect(201);
    return SessionDetail.parse(res.body).id;
  };
  /** One turn; returns the request its reply was written with. */
  const say = async (id: string, text: string) => {
    const spy = jest.spyOn(t.app.get(LlmProvider), 'streamChat');
    await http().post(`/sessions/${id}/turns`).set(USER_ID_HEADER, user).send({ text }).expect(200);
    const asked = spy.mock.calls[0]?.[0];
    spy.mockRestore();
    if (!asked) throw new Error('the model was not asked');
    return asked;
  };

  it('changes from turn to turn in a free talk and never enters the history', async () => {
    const id = await start({ mode: 'free' });
    const first = await say(id, 'I am fine today.');
    expect(first.turnNote).toContain('The learner is A2');
    expect(first.turnNote).toContain('the usual length');
    const second = await say(id, 'Yesterday I watched a film.');
    expect(second.turnNote).toContain('tell a story, 8 to 10 sentences long');
    const third = await say(id, 'I like the hero the most.');
    expect(third.turnNote).toContain('give your own opinion');
    expect(JSON.stringify(third.history)).not.toContain('Note for Sam');
  });

  it('keeps the reply English after Vietnamese; is left out for a word or a picture', async () => {
    const id = await start({ mode: 'free' });
    const note = (await say(id, 'Hôm qua mình đi biển với bạn.')).turnNote;
    expect(note).toContain('Reply in English');
    expect((await say(id, 'reluctant nghĩa là gì?')).turnNote).toContain('reluctant');
    expect((await say(id, 'My cat is called Mochi.')).turnNote).not.toContain('Mochi');
    expect((await say(id, "What is my cat's name?")).turnNote).toContain(
      '- "My cat is called Mochi."',
    );
    expect((await say(id, 'Cho mình xem ảnh Huế đi.')).turnNote).toBeUndefined();
    expect((await say(id, 'What does reluctant mean?')).turnNote).toBeUndefined();
    expect((await say(id, 'Show me a picture of Hue.')).turnNote).toBeUndefined();
  });

  it('keeps the short lines of a scene', async () => {
    const topics = await http().get('/topics?level=A2').set(USER_ID_HEADER, user).expect(200);
    const { items } = topics.body as { items: { id: string }[] };
    const id = await start({ mode: 'topic', topicId: items[0]?.id });
    await say(id, 'Hello, I need some help.');
    const { turnNote } = await say(id, 'I want to buy a ticket.');
    expect(turnNote).toContain('The learner is A2');
    expect(turnNote).toContain('the usual length');
  });
});
