import { randomUUID } from 'node:crypto';

import type { HttpClient, HttpRequest } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';

import { HttpPronunciationClient } from '../src/pronunciation/pronunciation.client';
import { MemoryRecordingStorage } from '../src/recordings/memory-recording.storage';
import {
  MAX_SCORED_TURNS,
  MAX_UNCLEAR_WORDS,
  SpokenTurnsChecker,
} from '../src/reports/spoken-turns.checker';
import { unclearWords } from '../src/reports/unclear-words';

import {
  InMemoryMessageRepository,
  InMemoryMistakeRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { FakePronunciationClient, scored } from './support/pronunciation';

beforeEach(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('unclearWords', () => {
  it('names wrong words only, and says what they sounded like and how to say them', () => {
    const result = scored(70, [['She'], ['has', 'understandable'], ['three', 'wrong', 31]], {
      misheard: [
        { wordIndex: 2, said: 'three', saidVi: 'số ba', heardAs: 'tree', heardAsVi: 'cái cây' },
      ],
      hints: [
        {
          group: 'th',
          severity: 1,
          wordIndexes: [2],
          titleVi: 'Âm th',
          messageVi: 'Từ *three*: /θ/ nghe như /t/.',
        },
      ],
    });
    expect(unclearWords(result)).toEqual([
      {
        index: 2,
        word: 'three',
        score: 31,
        explanationVi:
          'Nghe gần giống "tree" (cái cây). Đọc đúng là /ipa/. Từ "three": /θ/ nghe như /t/.',
      },
    ]);
  });

  it('does not trust the scorer about a soft last sound alone', () => {
    const phone = (expected: string, status: 'ok' | 'missing') => ({
      expected,
      heard: status === 'ok' ? expected : null,
      status,
    });
    const word = (phones: ReturnType<typeof phone>[]) => {
      const result = scored(70, [['has', 'wrong', 30]]);
      return unclearWords({ ...result, words: result.words.map((w) => ({ ...w, phones })) });
    };
    expect(word([phone('h', 'ok'), phone('æ', 'ok'), phone('z', 'missing')])).toEqual([]);
    expect(word([phone('h', 'missing'), phone('æ', 'ok'), phone('z', 'missing')])).toHaveLength(1);
    expect(word([phone('h', 'ok'), phone('æ', 'ok'), phone('t', 'missing')])).toHaveLength(1);
  });

  it('says nothing about an unclear recording, another sentence, or a name', () => {
    const wrong: Parameters<typeof scored>[1] = [['Three', 'wrong', 20]];
    expect(unclearWords(scored(70, wrong))).toHaveLength(1);
    expect(unclearWords(scored(70, wrong, { quality: 'warning' }))).toEqual([]);
    expect(unclearWords(scored(70, wrong, { matchesSentence: false }))).toEqual([]);
    expect(unclearWords(scored(70, [['In'], ['Nang', 'wrong', 10]]))).toEqual([]);
  });
});

describe('SpokenTurnsChecker', () => {
  async function setup(sentences: string[]) {
    const store = new InMemoryStore();
    const messages = new InMemoryMessageRepository(store);
    const mistakes = new InMemoryMistakeRepository(store);
    const recordings = new MemoryRecordingStorage();
    const scorer = new FakePronunciationClient();
    const session = await new InMemorySessionRepository(store).create({
      userId: randomUUID(),
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@12',
    });
    for (const content of sentences) {
      const { id } = await messages.append(session.id, {
        author: 'learner',
        content,
        state: 'complete',
      });
      await messages.setAudioKey(id, id);
      await recordings.put(id, Buffer.from('voice'), 'audio/webm');
    }
    const checker = new SpokenTurnsChecker(messages, mistakes, recordings, scorer);
    const saved = () => mistakes.listBySession(session.userId, session.id);
    return { store, checker, recordings, scorer, session, saved };
  }

  it('saves the least clear words once each, with the sentence, and the same again only once', async () => {
    const { checker, scorer, session, saved } = await setup(['I sink so.', 'We sink it is bad.']);
    scorer.answers.set('I sink so.', scored(60, [['I'], ['think', 'wrong', 40], ['so']]));
    scorer.answers.set('We sink it is bad.', scored(80, [['We'], ['think', 'wrong', 20]]));

    await expect(checker.check(session)).resolves.toEqual([60, 80]);
    await checker.check(session);
    expect(await saved()).toEqual([
      expect.objectContaining({
        kind: 'pronunciation',
        category: 'other',
        wrong: 'think',
        natural: 'We sink it is bad.',
        cardShown: false,
      }),
    ]);
  });

  it('never scores a turn with Vietnamese in it', async () => {
    const { checker, scorer, session } = await setup([
      'I forgot. Từ bí mật là gì?',
      'We think so.',
    ]);
    scorer.answers.set('I forgot. Từ bí mật là gì?', scored(10, [['I', 'wrong', 5]]));
    scorer.answers.set('We think so.', scored(90, [['We']]));
    await expect(checker.check(session)).resolves.toEqual([90]);
  });

  it('scores only the latest kept recordings, and keeps few words', async () => {
    const sentences = Array.from(
      { length: MAX_SCORED_TURNS + 2 },
      (_, i) => `Sentence number ${i}.`,
    );
    const { store, checker, scorer, session, saved } = await setup(sentences);
    for (const [i, text] of sentences.entries()) {
      scorer.answers.set(
        text,
        scored(50, [
          [`a${i}`, 'wrong', 10],
          [`b${i}`, 'wrong', 10],
        ]),
      );
    }
    const typed = store.messages.at(-1);
    if (typed) typed.audioKey = null;

    await checker.check(session);
    expect(scorer.texts).toEqual(sentences.slice(1, 1 + MAX_SCORED_TURNS));
    expect(await saved()).toHaveLength(MAX_UNCLEAR_WORDS);
  });

  it('never stops the report: no scorer, a gone recording or a broken store give nothing', async () => {
    const { store, checker, recordings, session, saved } = await setup(['I sink so.', 'Hello.']);
    recordings.objects.delete(store.messages[1]?.id ?? '');
    await expect(checker.check(session)).resolves.toEqual([]);
    recordings.failing = true;
    await expect(checker.check(session)).resolves.toEqual([]);
    expect(await saved()).toEqual([]);
  });
});

describe('HttpPronunciationClient', () => {
  const ask = (answer: () => Promise<Response>) => {
    const requests: HttpRequest[] = [];
    const http: HttpClient = {
      send: (request) => {
        requests.push(request);
        return answer();
      },
    };
    const client = new HttpPronunciationClient(http, { PRONUNCIATION_SVC_URL: 'http://pron:8002' });
    const recording = { data: Buffer.from('voice'), mime: 'audio/webm' };
    const { signal } = new AbortController();
    const result = client.assess('user-1', recording, 'I sink so.', signal);
    const said = () => client.asSaid('user-1', recording, 'I watched it.', signal);
    return { requests, result, said };
  };

  it('sends the recording and the sentence as the learner', async () => {
    const { requests, result } = ask(() => Promise.resolve(Response.json(scored(70, [['I']]))));
    await expect(result).resolves.toMatchObject({ overall: 70, matchesSentence: true });
    expect(String(requests[0]?.url)).toBe('http://pron:8002/assess/custom');
    expect(requests[0]?.headers).toEqual({ 'x-user-id': 'user-1' });
    expect((requests[0]?.body as FormData).get('text')).toBe('I sink so.');
  });

  it('gives no score when the service is busy, down or answers something else', async () => {
    const answers = [
      () => Promise.resolve(new Response(null, { status: 503 })),
      () => Promise.reject(new TypeError('fetch failed')),
      () => Promise.resolve(Response.json({ hello: 'you' })),
    ];
    for (const answer of answers) {
      await expect(ask(answer).result).resolves.toBeNull();
      await expect(ask(answer).said()).resolves.toBe('I watched it.');
    }
  });

  it('answers with the text as it was said', async () => {
    const { requests, said } = ask(() => Promise.resolve(Response.json({ text: 'I watch it.' })));
    await expect(said()).resolves.toBe('I watch it.');
    expect(String(requests[1]?.url)).toBe('http://pron:8002/assess/endings');
  });
});
