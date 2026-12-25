import { randomUUID } from 'node:crypto';

import { createEnvelope, ROUTING_KEYS, SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { UserDeletedConsumer } from '../src/learners/user-deleted.consumer';
import { FakeStructuredLlm } from '../src/llm/fake-structured.llm';
import type { StructuredRequest } from '../src/llm/structured-llm';
import type { FakeHistoryEntry } from '../src/weaknesses/fake-weakness-history.repository';

import { VideoTurns } from './support/video-turns';

// T028 (feature 014, US4): the learner's sentences stay out of the logs, the generator gets text
// only, and deleting the account removes the practice sessions and their topics.

const SAID = 'I go to Lotus market yesterday';
const WORD = 'zucchini';

describe('weakness practice privacy', () => {
  const v = new VideoTurns();
  const modelRequests: StructuredRequest[] = [];

  beforeAll(async () => {
    await v.start();
    const original = FakeStructuredLlm.prototype.generateObject;
    jest.spyOn(FakeStructuredLlm.prototype, 'generateObject').mockImplementation(function (
      this: FakeStructuredLlm,
      req,
      signal,
    ) {
      modelRequests.push(req);
      return original.call(this, req, signal);
    });
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    await v.stop();
  });
  beforeEach(() => {
    modelRequests.length = 0;
    v.requests.length = 0;
    v.t.reviewWords.available = [WORD];
  });

  const http = () => request(v.t.app.getHttpServer());

  function historyOf(userId: string): FakeHistoryEntry[] {
    return [1, 2, 3].map((hour) => ({
      userId,
      sessionId: randomUUID(),
      status: 'ended',
      reportStatus: 'ready',
      startedAt: new Date(v.t.clock.now().getTime() - hour * 3_600_000),
      corrections: [
        {
          original: SAID,
          corrected: 'I went to Lotus market yesterday',
          explanationVi: 'Dùng quá khứ đơn.',
          type: 'grammar',
          category: 'tense',
        },
      ],
    }));
  }

  const start = async (userId: string) =>
    SessionDetail.parse(
      (await http().post('/weaknesses/practice').set(USER_ID_HEADER, userId).send({}).expect(201))
        .body,
    );

  it('writes no learner sentence, review word or id to any log line (FR-028)', async () => {
    const userId = randomUUID();
    v.t.weaknessHistory.replace(historyOf(userId));
    const nest: unknown[] = [];
    const spies = (['log', 'warn', 'error', 'debug', 'verbose'] as const).map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
        nest.push(args);
      }),
    );
    const httpLinesBefore = v.t.logLines.length;
    await http().get('/weaknesses').set(USER_ID_HEADER, userId).expect(200);
    await http().get('/weaknesses/practice/preview').set(USER_ID_HEADER, userId).expect(200);
    await start(userId);
    for (const spy of spies) spy.mockRestore();

    const own = JSON.stringify(nest);
    expect(own).toContain('practice start');
    expect(own).not.toContain(userId);
    const all = own + v.t.logLines.slice(httpLinesBefore).join('\n');
    expect(all).not.toMatch(/Lotus/i);
    expect(all).not.toContain(WORD);
  });

  it('gives the generator text only: no audio and no picture (FR-026)', async () => {
    const userId = randomUUID();
    v.t.weaknessHistory.replace(historyOf(userId));
    await start(userId);
    expect(modelRequests).toHaveLength(1);
    const sent = modelRequests[0];
    expect(sent?.input).toContain(SAID);
    expect(Object.keys(sent ?? {}).sort()).toEqual([
      'input',
      'jsonSchema',
      'purpose',
      'systemInstruction',
    ]);
    expect(typeof sent?.input).toBe('string');
    // The opener of the conversation has no picture or recording either.
    expect(v.requests).toHaveLength(1);
    expect(v.requests[0]).not.toHaveProperty('pictures');
    expect(v.requests[0]).not.toHaveProperty('audio');
    expect(v.t.recordings.objects.size).toBe(0);
  });

  it("deletes the learner's practice sessions and topics and keeps another learner's (SC-008)", async () => {
    const [doomed, kept] = [randomUUID(), randomUUID()];
    v.t.weaknessHistory.replace([...historyOf(doomed), ...historyOf(kept)]);
    await start(doomed);
    await start(kept);
    const left = (userId: string) => ({
      practices: [...v.t.store.sessions.values()].filter(
        (row) => row.userId === userId && row.weaknessFocus !== null,
      ).length,
      topics: [...v.t.store.topics.values()].filter((row) => row.ownerId === userId).length,
    });
    expect(left(doomed)).toEqual({ practices: 1, topics: 1 });

    await v.t.app
      .get(UserDeletedConsumer)
      .onUserDeleted(createEnvelope(ROUTING_KEYS.USER_DELETED, { userId: doomed }));
    expect(left(doomed)).toEqual({ practices: 0, topics: 0 });
    expect(left(kept)).toEqual({ practices: 1, topics: 1 });
  });
});
