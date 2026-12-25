import type {
  AuthResponse,
  CreateTopicDraftRequest,
  CreateTopicRequest,
  Me,
  SessionDetail,
  Topic,
  TopicCard,
  TopicCategory,
  TopicDraft,
  TopicLevel,
  TopicRefusal,
} from '@echo-lingo/contracts';
import type { BrowserContext, Page } from '@playwright/test';

// Mocked REST for the topic screens (feature 005); Socket.IO goes to mock-conversation-gateway.mjs.

export const ORIGIN = 'http://127.0.0.1:3100';
export const MOCK_SOCKET = 'http://127.0.0.1:3101';
export const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST, PATCH, DELETE',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

export const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

export function learner(cefrLevel: Me['profile']['cefrLevel'] = 'B1'): Me {
  return {
    id: '7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
    email: 'lan@example.com',
    emailVerified: true,
    hasPassword: true,
    linkedProviders: [],
    profile: {
      displayName: 'Lan',
      cefrLevel,
      goals: ['travel'],
      preferredVoice: 'af_heart',
      speechRate: 'normal',
      saveRecordings: false,
      correctionMode: 'balanced',
      memoryEnabled: false,
      nativeLanguage: 'vi',
      avatarUrl: null,
      onboardingCompleted: true,
    },
  };
}

interface Seed {
  n: number;
  title: string;
  summaryVi: string;
  category: TopicCategory;
  level: TopicLevel;
  partnerRole: string;
  learnerRole: string;
  words: string[];
}

const SEEDS: Seed[] = [
  {
    n: 1,
    title: 'Introducing yourself',
    summaryVi: 'Giới thiệu bản thân với một người bạn mới.',
    category: 'everyday',
    level: 'A1',
    partnerRole: 'a friendly new classmate',
    learnerRole: 'a student meeting a new classmate',
    words: ['name', 'from', 'student', 'live', 'like', 'nice to meet'],
  },
  {
    n: 2,
    title: 'Ordering food at a restaurant',
    summaryVi: 'Gọi món, hỏi về thực đơn và thanh toán tại nhà hàng.',
    category: 'situations',
    level: 'B1',
    partnerRole: 'a friendly waiter at Lotus Restaurant',
    learnerRole: 'a customer having dinner',
    words: ['menu', 'reservation', 'starter', 'main course', 'bill', 'tip'],
  },
  {
    n: 3,
    title: 'Shopping for clothes',
    summaryVi: 'Mua quần áo: hỏi cỡ, màu, thử đồ và trả giá.',
    category: 'situations',
    level: 'B1',
    partnerRole: 'a shop assistant in a clothes shop',
    learnerRole: 'a customer looking for a jacket',
    words: ['size', 'fitting room', 'discount', 'receipt', 'refund', 'on sale'],
  },
  {
    n: 4,
    title: 'Team meeting',
    summaryVi: 'Tham gia cuộc họp nhóm: báo cáo tiến độ và đề xuất.',
    category: 'work_study',
    level: 'B1',
    partnerRole: 'a team leader running a weekly meeting',
    learnerRole: 'a team member giving a short update',
    words: ['agenda', 'update', 'deadline', 'suggest', 'on track', 'progress'],
  },
  {
    n: 5,
    title: 'Job interview',
    summaryVi: 'Luyện phỏng vấn xin việc bằng tiếng Anh.',
    category: 'work_study',
    level: 'B2',
    partnerRole: 'an interviewer at a friendly software company',
    learnerRole: 'a candidate applying for a junior position',
    words: ['experience', 'strength', 'deadline', 'team player', 'salary', 'skills'],
  },
];

const detailOf = (seed: Seed): Topic => ({
  id: uuid(seed.n),
  kind: 'library',
  title: seed.title,
  summaryVi: seed.summaryVi,
  category: seed.category,
  level: seed.level,
  targetWordCount: seed.words.length,
  createdAt: '2026-12-01T00:00:00.000Z',
  request: null,
  scenario: {
    partnerRole: seed.partnerRole,
    learnerRole: seed.learnerRole,
    setting: 'A busy place on a Friday evening; the scene has just begun.',
    goals: ['Say what you need', 'Ask one question', 'Say thank you'],
  },
  targetWords: seed.words.map((text) => ({ text, forms: [] })),
});

export const LIBRARY: Topic[] = SEEDS.map(detailOf);
export const cardOf = ({
  id,
  kind,
  title,
  summaryVi,
  category,
  level,
  targetWordCount,
  createdAt,
}: Topic): TopicCard => ({
  id,
  kind,
  title,
  summaryVi,
  category,
  level,
  targetWordCount,
  createdAt,
});

export function freeSession(id = uuid(900)): SessionDetail {
  return {
    id,
    mode: 'free',
    status: 'open',
    cefrLevel: 'B1',
    startedAt: '2026-12-12T08:00:00.000Z',
    endedAt: null,
    durationSec: null,
    turnCount: 0,
    topicTitle: null,
    topicKind: null,
    targetWords: null,
    imageTheme: null,
    topic: null,
    usedWords: [],
    messages: [
      {
        id: uuid(901),
        seq: 1,
        author: 'partner',
        content: 'Hi there! What would you like to talk about today?',
        state: 'complete',
        createdAt: '2026-12-12T08:00:01.000Z',
        hasRecording: false,
        audioDurationMs: null,
        corrections: [],
        videos: [],
        videoOffer: null,
        images: [],
        imageStep: null,
      },
    ],
  };
}

/** The session `POST /api/sessions` answers for a topic (and `GET /api/sessions/:id` after it). */
export function topicSession(topic: Topic, id = uuid(900)): SessionDetail {
  return {
    id,
    mode: topic.kind === 'library' ? 'topic' : 'custom',
    status: 'open',
    cefrLevel: 'B1',
    startedAt: '2026-12-12T08:00:00.000Z',
    endedAt: null,
    durationSec: null,
    turnCount: 0,
    topicTitle: topic.title,
    topicKind: topic.kind,
    targetWords: null,
    imageTheme: null,
    topic: {
      title: topic.title,
      summaryVi: topic.summaryVi,
      category: topic.category,
      level: topic.level,
      kind: topic.kind,
      scenario: topic.scenario,
      targetWords: topic.targetWords,
    },
    usedWords: [],
    messages: [
      {
        id: uuid(901),
        seq: 1,
        author: 'partner',
        content: 'Welcome! Have you got a table booked?',
        state: 'complete',
        createdAt: '2026-12-12T08:00:01.000Z',
        hasRecording: false,
        audioDurationMs: null,
        corrections: [],
        videos: [],
        videoOffer: null,
        images: [],
        imageStep: null,
      },
    ],
  };
}

/** A 0.1 s silent WAV, enough for `new Audio(url).play()`. */
const SILENCE = Buffer.concat([
  Buffer.from('RIFF', 'ascii'),
  Buffer.from([0x24, 0x08, 0, 0]),
  Buffer.from('WAVEfmt ', 'ascii'),
  Buffer.from([16, 0, 0, 0, 1, 0, 1, 0, 0x40, 0x1f, 0, 0, 0x80, 0x3e, 0, 0, 2, 0, 16, 0]),
  Buffer.from('data', 'ascii'),
  Buffer.from([0x00, 0x08, 0, 0]),
  Buffer.alloc(0x800),
]);

export type DraftAnswer =
  | { status: 200; draft?: Partial<TopicDraft> }
  | { status: 422; reason: TopicRefusal }
  | { status: 429; retryAfterSec: number }
  | { status: 503; code?: 'LLM_UNAVAILABLE' | 'LLM_RATE_LIMITED' };

export interface TopicMocks {
  /** Query strings of every `GET /api/topics` call, newest last. */
  listCalls: string[];
  /** Bodies of every `POST /api/topics/drafts`. */
  draftBodies: CreateTopicDraftRequest[];
  /** Bodies of every `POST /api/topics`. */
  createdBodies: CreateTopicRequest[];
  /** Bodies of every `PATCH /api/topics/:id`. */
  updatedBodies: { id: string; body: CreateTopicRequest }[];
  /** Topic ids passed to `DELETE /api/topics/:id`. */
  deletedIds: string[];
  /** Bodies of every `POST /api/sessions`. */
  sessionBodies: { mode: string; topicId?: string }[];
  /** Texts sent to `/api/speech/tts`. */
  spoken: string[];
}

interface MockOptions {
  me?: Me;
  library?: Topic[];
  ownTopics?: Topic[];
  sessionFails?: boolean;
  /** The first `POST /api/sessions` fails with 503, later ones succeed. */
  sessionFailsOnce?: boolean;
  session?: SessionDetail;
  draftAnswers?: DraftAnswer[];
  createRefusal?: TopicRefusal;
  patchRefusal?: TopicRefusal;
}

const NOT_FOUND = { code: 'NOT_FOUND', message: 'no', requestId: 'req-00000001' };

/** The scripted gateway of the topic screens: one method per route, `null` = not mine. */
class TopicGateway {
  readonly mocks: TopicMocks = {
    listCalls: [],
    draftBodies: [],
    createdBodies: [],
    updatedBodies: [],
    deletedIds: [],
    sessionBodies: [],
    spoken: [],
  };
  private readonly me: Me;
  private readonly library: Topic[];
  private readonly ownTopics: Topic[];
  private readonly draftQueue: DraftAnswer[];
  private pendingStartFailure: boolean;

  constructor(private readonly options: MockOptions) {
    this.me = options.me ?? learner();
    this.library = options.library ?? LIBRARY;
    this.ownTopics = [...(options.ownTopics ?? [])];
    this.draftQueue = [...(options.draftAnswers ?? [])];
    this.pendingStartFailure = options.sessionFailsOnce ?? false;
  }

  /** Status and JSON body of a REST call, or the SILENCE sound for the speech route. */
  answer(
    method: string,
    url: URL,
    body: unknown,
  ): { status: number; json?: unknown; sound?: true } {
    const { pathname } = url;
    if (pathname === '/api/auth/refresh') {
      const response: AuthResponse = { accessToken: 'token', user: this.me };
      return { status: 200, json: response };
    }
    if (pathname === '/api/speech/tts') {
      this.mocks.spoken.push((body as { text: string }).text);
      return { status: 200, sound: true };
    }
    return this.answerTopic(method, url, body) ?? this.answerSession(method, url, body);
  }

  private answerTopic(
    method: string,
    url: URL,
    body: unknown,
  ): { status: number; json?: unknown } | null {
    const routes: Record<string, () => { status: number; json?: unknown }> = {
      'GET /api/topics': () => this.list(url),
      'GET /api/topics/mine': () => this.listMine(url),
      'POST /api/topics/drafts': () => this.draft(body),
      'POST /api/topics': () => this.createOwn(body),
    };
    const matched = routes[`${method} ${url.pathname}`];
    if (matched) return matched();
    const idMatch = /^\/api\/topics\/([^/]+)$/.exec(url.pathname);
    return idMatch?.[1] ? this.topicById(method, idMatch[1], body) : null;
  }

  private topicById(
    method: string,
    id: string,
    body: unknown,
  ): { status: number; json?: unknown } | null {
    if (method === 'PATCH') return this.updateOwn(id, body);
    if (method === 'DELETE') return this.deleteOwn(id);
    const topic = [...this.library, ...this.ownTopics].find((t) => t.id === id);
    return topic ? { status: 200, json: topic } : null;
  }

  private answerSession(
    method: string,
    url: URL,
    body: unknown,
  ): { status: number; json?: unknown } {
    const { pathname } = url;
    if (pathname === '/api/sessions' && method === 'POST') return this.start(body);
    if (pathname === '/api/sessions' && method === 'GET') return this.sessionsList();
    const sessionId = this.options.session?.id ?? uuid(900);
    if (pathname === `/api/sessions/${sessionId}`) return this.session();
    return { status: 404, json: NOT_FOUND };
  }

  private draft(body: unknown) {
    const req = body as CreateTopicDraftRequest;
    this.mocks.draftBodies.push(req);
    const next = this.draftQueue.shift() ?? { status: 200 };
    if (next.status === 422) {
      return {
        status: 422,
        json: {
          code: 'TOPIC_REJECTED',
          message: 'rejected',
          requestId: 'req-00000001',
          details: { reason: next.reason },
        },
      };
    }
    if (next.status === 429) {
      return {
        status: 429,
        json: {
          code: 'TOPIC_LIMIT_REACHED',
          message: 'limit',
          requestId: 'req-00000001',
          details: { retryAfterSec: next.retryAfterSec },
        },
      };
    }
    if (next.status === 503) {
      return {
        status: 503,
        json: {
          code: next.code ?? 'LLM_UNAVAILABLE',
          message: 'unavailable',
          requestId: 'req-00000001',
        },
      };
    }
    const base: TopicDraft = {
      title: 'Returning a broken phone',
      summaryVi: 'Trả lại chiếc điện thoại bị hỏng ở cửa hàng.',
      category: 'situations',
      level: req.level,
      scenario: {
        partnerRole: 'a helpful shop assistant',
        learnerRole: 'a customer with a broken phone',
        setting: 'At the customer service desk of a phone shop.',
        goals: ['Explain the issue', 'Ask for a refund'],
      },
      targetWords: [
        { text: 'receipt', forms: [] },
        { text: 'refund', forms: [] },
        { text: 'warranty', forms: [] },
        { text: 'screen', forms: [] },
        { text: 'exchange', forms: [] },
        { text: 'buy', forms: ['bought'] },
      ],
      request: req.request,
      fingerprint: 'mock-fingerprint',
      ...next.draft,
    };
    return { status: 200, json: base };
  }

  private createOwn(body: unknown) {
    const req = body as CreateTopicRequest;
    this.mocks.createdBodies.push(req);
    if (this.options.createRefusal) {
      return {
        status: 422,
        json: {
          code: 'TOPIC_REJECTED',
          message: 'rejected',
          requestId: 'req-00000001',
          details: { reason: this.options.createRefusal },
        },
      };
    }
    const own: Topic = {
      id: uuid(700 + this.ownTopics.length),
      kind: 'own',
      title: req.title,
      summaryVi: req.summaryVi,
      category: req.category,
      level: req.level,
      targetWordCount: req.targetWords.length,
      createdAt: '2026-12-12T08:00:00.000Z',
      scenario: req.scenario,
      targetWords: req.targetWords,
      request: req.request ?? null,
    };
    this.ownTopics.unshift(own);
    return { status: 201, json: own };
  }

  private listMine(url: URL) {
    const page = Number(url.searchParams.get('page') ?? '1');
    return {
      status: 200,
      json: {
        items: this.ownTopics.slice((page - 1) * 24, page * 24).map(cardOf),
        page,
        pageSize: 24,
        total: this.ownTopics.length,
      },
    };
  }

  private updateOwn(id: string, body: unknown) {
    const req = body as CreateTopicRequest;
    this.mocks.updatedBodies.push({ id, body: req });
    if (this.options.patchRefusal) {
      return {
        status: 422,
        json: {
          code: 'TOPIC_REJECTED',
          message: 'rejected',
          requestId: 'req-00000001',
          details: { reason: this.options.patchRefusal },
        },
      };
    }
    const index = this.ownTopics.findIndex((t) => t.id === id);
    if (index === -1) return { status: 404, json: NOT_FOUND };
    const existing = this.ownTopics[index] as Topic;
    const updated: Topic = {
      ...existing,
      title: req.title,
      summaryVi: req.summaryVi,
      category: req.category,
      level: req.level,
      targetWordCount: req.targetWords.length,
      scenario: req.scenario,
      targetWords: req.targetWords,
    };
    this.ownTopics[index] = updated;
    return { status: 200, json: updated };
  }

  private deleteOwn(id: string) {
    this.mocks.deletedIds.push(id);
    const index = this.ownTopics.findIndex((t) => t.id === id);
    if (index === -1) return { status: 404, json: NOT_FOUND };
    this.ownTopics.splice(index, 1);
    return { status: 204 };
  }

  private list(url: URL) {
    this.mocks.listCalls.push(url.search);
    const level = url.searchParams.get('level');
    const category = url.searchParams.get('category');
    const q = url.searchParams.get('q')?.toLowerCase();
    const items = this.library
      .filter((t) => !level || t.level === level)
      .filter((t) => !category || t.category === category)
      .filter((t) => !q || t.title.toLowerCase().includes(q));
    return {
      status: 200,
      json: { items: items.map(cardOf), page: 1, pageSize: 24, total: items.length },
    };
  }

  private start(body: unknown) {
    const request = body as { mode: string; topicId?: string };
    this.mocks.sessionBodies.push(request);
    if (this.options.sessionFails) return { status: 404, json: NOT_FOUND };
    if (this.pendingStartFailure) {
      this.pendingStartFailure = false;
      return {
        status: 503,
        json: { code: 'LLM_UNAVAILABLE', message: 'no', requestId: 'req-00000002' },
      };
    }
    if (request.mode === 'free') {
      return { status: 201, json: this.options.session ?? freeSession() };
    }
    const chosen = [...this.library, ...this.ownTopics].find((t) => t.id === request.topicId);
    if (!chosen) return { status: 404, json: NOT_FOUND };
    const session = this.options.session ?? topicSession(chosen);
    return { status: 201, json: session };
  }

  private sessionsList() {
    const s = this.options.session;
    const items = s
      ? [
          {
            id: s.id,
            mode: s.mode,
            status: s.status,
            cefrLevel: s.cefrLevel,
            startedAt: s.startedAt,
            endedAt: s.endedAt,
            durationSec: s.durationSec,
            turnCount: s.turnCount,
            topicTitle: s.topicTitle,
            topicKind: s.topicKind,
            targetWords: s.targetWords,
          },
        ]
      : [];
    return { status: 200, json: { items, page: 1, pageSize: 20, total: items.length } };
  }

  private session() {
    if (this.options.session) return { status: 200, json: this.options.session };
    const started = this.mocks.sessionBodies.at(-1);
    if (started?.mode === 'free') return { status: 200, json: freeSession() };
    const chosen = [...this.library, ...this.ownTopics].find((t) => t.id === started?.topicId);
    return chosen ? { status: 200, json: topicSession(chosen) } : { status: 404, json: NOT_FOUND };
  }
}

export async function mockTopics(
  page: Page,
  context: BrowserContext,
  options: MockOptions = {},
): Promise<TopicMocks> {
  const gateway = new TopicGateway(options);
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const body =
      req.method() === 'POST' || req.method() === 'PATCH'
        ? (req.postDataJSON() as unknown)
        : undefined;
    const answer = gateway.answer(req.method(), new URL(req.url()), body);
    if (answer.sound) {
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'audio/wav' },
        body: SILENCE,
      });
    }
    if (answer.status === 204) {
      return route.fulfill({ status: 204, headers: CORS });
    }
    return route.fulfill({ status: answer.status, headers: CORS, json: answer.json });
  });
  return gateway.mocks;
}
