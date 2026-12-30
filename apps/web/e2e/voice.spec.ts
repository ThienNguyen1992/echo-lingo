import type { AuthResponse, Me, SessionDetail } from '@echo-lingo/contracts';
import { expect, test } from '@playwright/test';
import type { BrowserContext, Page } from '@playwright/test';

import { pressEnterToSend, pressSpeak } from './support/talk-room';

// T028 (feature 004, US1): hold the speak button, release, see what was heard and the reply.
// Chrome's fake microphone answers getUserMedia; REST is mocked with page.route and Socket.IO goes
// to e2e/support/mock-conversation-gateway.mjs.

const ORIGIN = 'http://127.0.0.1:3100';
const MOCK_SOCKET = 'http://127.0.0.1:3101';
const CORS = {
  'access-control-allow-origin': ORIGIN,
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': 'content-type, x-request-id, authorization',
  'access-control-allow-methods': 'GET, POST',
  'access-control-expose-headers': 'x-request-id, x-access-token',
};

const LEARNER: Me = {
  id: '7a1b2c3d-4e5f-4a6b-9c7d-8e9f0a1b2c3d',
  email: 'lan@example.com',
  emailVerified: true,
  hasPassword: true,
  linkedProviders: [],
  profile: {
    displayName: 'Lan',
    cefrLevel: 'B1',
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

const OPENER = "Hi, I'm Sam! It's nice to meet you. How's your day going so far?";
const TRANSCRIPT = 'Hello Sam, I would like to practise speaking.';

// Each test has its own session: they share one mock gateway and one of them cuts the network.
const session = (id: string): SessionDetail => ({
  id,
  mode: 'free',
  status: 'open',
  cefrLevel: 'B1',
  startedAt: '2026-12-10T08:00:00.000Z',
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
      id: `${id.slice(0, 24)}000000000001`,
      seq: 1,
      author: 'partner',
      content: OPENER,
      state: 'complete',
      createdAt: '2026-12-10T08:00:01.000Z',
      hasRecording: false,
      audioDurationMs: null,
      corrections: [],
      videos: [],
      videoOffer: null,
      images: [],
      imageStep: null,
    },
  ],
});
const SESSIONS = {
  speak: session('a1000000-0000-4000-8000-000000000001'),
  denied: session('a1000000-0000-4000-8000-000000000002'),
  typing: session('a1000000-0000-4000-8000-000000000003'),
  space: session('a1000000-0000-4000-8000-000000000004'),
  drop: session('a1000000-0000-4000-8000-000000000005'),
  unsupported: session('a1000000-0000-4000-8000-000000000006'),
  highlight: session('a1000000-0000-4000-8000-000000000007'),
  voiceOff: session('a1000000-0000-4000-8000-000000000008'),
  opener: session('a1000000-0000-4000-8000-000000000009'),
  noAudio: session('a1000000-0000-4000-8000-00000000000a'),
  repeat: session('a1000000-0000-4000-8000-00000000000b'),
  repeatThenOk: session('a1000000-0000-4000-8000-00000000000c'),
  interruptSpeak: session('a1000000-0000-4000-8000-00000000000d'),
  interruptStop: session('a1000000-0000-4000-8000-00000000000e'),
  voiceControls: session('a1000000-0000-4000-8000-00000000000f'),
  subtitles: session('a1000000-0000-4000-8000-000000000011'),
  cancel: session('a1000000-0000-4000-8000-000000000012'),
  hint: session('a1000000-0000-4000-8000-000000000013'),
  words: session('a1000000-0000-4000-8000-000000000014'),
  history: {
    ...session('a1000000-0000-4000-8000-000000000010'),
    status: 'ended' as const,
    endedAt: '2026-12-10T08:05:00.000Z',
    durationSec: 300,
    turnCount: 2,
  },
  // The mock gateway sends this session's turn events to every tab (ROOM_SESSIONS).
  room: session('a1000000-0000-4000-8000-0000000000f1'),
};

/** A silent mono 8 kHz WAV of 0.7 s, as base64 (decodes in any browser). */
function silentWav(): string {
  const data = 11_200;
  const buffer = Buffer.alloc(44 + data);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + data, 4);
  buffer.write('WAVEfmt ', 8);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);
  buffer.writeUInt16LE(1, 22);
  buffer.writeUInt32LE(8000, 24);
  buffer.writeUInt32LE(16_000, 28);
  buffer.writeUInt16LE(2, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(data, 40);
  return buffer.toString('base64');
}

test.afterEach(async ({ page }) => {
  await page.unrouteAll({ behavior: 'ignoreErrors' });
});

async function openConversation(
  page: Page,
  context: BrowserContext,
  detail: SessionDetail,
  /** The NDJSON lines the replay route answers with (the opener of a new conversation). */
  replayLines: object[] = [],
) {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === `/api/sessions/${detail.id}`) {
      return route.fulfill({ status: 200, headers: CORS, json: detail });
    }
    if (pathname.endsWith('/speech') && replayLines.length > 0) {
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/x-ndjson' },
        body: replayLines.map((line) => JSON.stringify(line)).join('\n') + '\n',
      });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  await page.goto(`/talk/${detail.id}`);
  // Joined; an ended conversation has no composer, only its messages.
  if (detail.status === 'ended') await expect(messagesOf(page)).toBeVisible();
  else await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
}

const messagesOf = (page: Page) => page.getByRole('list', { name: 'Tin nhắn' });

test('hold the button, release → the transcript is the learner message, then the reply', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.speak);
  await pressSpeak(page);
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.mouse.up();

  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveText(
    new RegExp(TRANSCRIPT),
  );
  await expect(
    messagesOf(page)
      .locator('[data-author="partner"]')
      .getByText(/What do you like to do on weekends\?/),
  ).toBeVisible();
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
  // Typing still works next to speaking.
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

for (const way of ['dragging away', 'pressing Escape'] as const) {
  test(`${way} throws the recording away and sends nothing`, async ({ page, context }) => {
    await openConversation(page, context, SESSIONS.cancel);
    await pressSpeak(page);
    await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
    await page.waitForTimeout(900);
    if (way === 'pressing Escape') {
      await page.keyboard.press('Escape');
    } else {
      await page.mouse.move(5, 5);
      await expect(page.getByText('Thả ra để huỷ')).toBeVisible();
    }
    await page.mouse.up();

    await expect(page.getByText('Đã huỷ bản ghi, chưa gửi gì cả.')).toBeVisible();
    await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
    await page.waitForTimeout(500);
    await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveCount(0);
  });
}

test('the hint shows words, then a sentence starter, then an example answer', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.hint);
  let asked = 0;
  await page.route(`**/api/sessions/${SESSIONS.hint.id}/hint`, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    asked += 1;
    await route.fulfill({
      status: 200,
      headers: CORS,
      json: { words: ['usually', 'weekends'], phrase: 'I usually…', example: 'I usually read.' },
    });
  });

  await page.getByRole('button', { name: 'Gợi ý', exact: true }).click();
  await expect(page.getByText('usually · weekends')).toBeVisible();
  await expect(page.getByText('I usually…')).toBeHidden();
  await page.getByRole('button', { name: 'Gợi ý thêm' }).click();
  await expect(page.getByText('I usually…')).toBeVisible();
  await expect(page.getByText('I usually read.')).toBeHidden();
  await page.getByRole('button', { name: 'Xem câu mẫu' }).click();
  await expect(page.getByText('I usually read.')).toBeVisible();
  expect(asked).toBe(1);

  // Answering starts over for the partner's next message.
  await page.getByLabel('Tin nhắn của bạn').fill('I like reading.');
  await pressEnterToSend(page);
  await expect(page.getByText('usually · weekends')).toBeHidden();
  await expect(page.getByRole('button', { name: 'Gợi ý', exact: true })).toBeEnabled();
});

test('a tapped word shows its meaning and can be kept for review', async ({ page, context }) => {
  await openConversation(page, context, SESSIONS.words);
  await page.getByLabel('Tin nhắn của bạn').fill('Hello Sam');
  await pressEnterToSend(page);
  const reply = messagesOf(page).locator('[data-author="partner"]').last();
  const answers = [
    {
      status: 503,
      json: { statusCode: 503, code: 'LLM_UNAVAILABLE', message: 'x', requestId: 'r' },
    },
    { status: 200, json: { phrase: 'weekend', meaningVi: 'cuối tuần', example: 'I rest.' } },
  ];
  const asked: unknown[] = [];
  const saved: unknown[] = [];
  await page.route(`**/api/sessions/${SESSIONS.words.id}/messages/*/word-meaning`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    asked.push(route.request().postDataJSON());
    return route.fulfill({ headers: CORS, ...answers[asked.length - 1] });
  });
  await page.route(`**/api/sessions/${SESSIONS.words.id}/saved-words`, (route) => {
    if (route.request().method() === 'OPTIONS') return route.fallback();
    saved.push(route.request().postDataJSON());
    return route.fulfill({ status: 204, headers: CORS });
  });

  // By keyboard: one Tab stop per sentence, the arrows walk through the words.
  const on = reply.getByRole('button', { name: 'on', exact: true });
  await on.focus();
  await page.keyboard.press('ArrowRight');
  await expect(reply.getByRole('button', { name: 'weekends' })).toBeFocused();
  await page.keyboard.press('Enter');
  const card = page.getByRole('region', { name: 'Nghĩa của từ weekends' });
  await card.getByRole('button', { name: 'Thử lại' }).click();
  await expect(card.getByText('Nghĩa do AI viết, có thể sai.')).toBeInViewport();
  await expect(card.getByText('cuối tuần')).toBeVisible();
  await card.getByRole('button', { name: 'Lưu vào Ôn tập' }).click();
  await expect(card.getByRole('button', { name: 'Đã lưu vào Ôn tập' })).toBeDisabled();
  expect(saved).toEqual([answers[1]?.json]);

  // The same word again is not asked twice.
  await card.getByRole('button', { name: 'Đóng nghĩa của từ' }).click();
  await expect(card).toBeHidden();
  await reply.getByRole('button', { name: 'weekends' }).click();
  await expect(card.getByText('cuối tuần')).toBeVisible();
  expect(asked).toEqual([{ word: 'weekends' }, { word: 'weekends' }]);
});

test('a recording shorter than half a second is dropped with a hint', async ({ page, context }) => {
  await openConversation(page, context, SESSIONS.typing);
  await pressSpeak(page);
  await page.mouse.up(); // a tap: far under 0.5 s
  await expect(page.getByText(/Giữ nút lâu hơn một chút/)).toBeVisible();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveCount(0);
});

test('refusing the microphone shows Vietnamese help and typing still works', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = () =>
      Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  });
  await openConversation(page, context, SESSIONS.denied);
  await pressSpeak(page);
  await page.mouse.up();

  await expect(page.getByText(/Trình duyệt đang chặn micro/)).toBeVisible();
  const composer = page.getByLabel('Tin nhắn của bạn');
  await composer.fill('I can type instead');
  await expect(page.getByRole('button', { name: 'Gửi' })).toBeEnabled();
});

test('Space while typing types a space; Space with no text field focused records', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.space);
  const composer = page.getByLabel('Tin nhắn của bạn');

  await composer.focus();
  await page.keyboard.type('hello world');
  await expect(composer).toHaveValue('hello world');
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
  await composer.fill('');

  await composer.blur();
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  await page.keyboard.down('Space');
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.keyboard.up('Space');
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveText(
    new RegExp(TRANSCRIPT),
  );
  await expect(composer).toHaveValue('');
});

test('losing the connection while recording discards the recording with a message', async ({
  page,
  context,
}) => {
  test.setTimeout(60_000);
  await openConversation(page, context, SESSIONS.drop);
  await pressSpeak(page);
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();

  await fetch(`${MOCK_SOCKET}/__drop?session=${SESSIONS.drop.id}&ms=4000`);
  await expect(page.getByText(/Mất kết nối nên bản ghi đã bị bỏ/)).toBeVisible({ timeout: 8_000 });
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeHidden();
  await page.mouse.up();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveCount(0);
});

test('without a microphone API the speak button is hidden with a note', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', { value: undefined, configurable: true });
  });
  await openConversation(page, context, SESSIONS.unsupported);
  await expect(page.getByRole('button', { name: 'Giữ để nói' })).toBeHidden();
  await expect(page.getByText(/chưa hỗ trợ ghi âm/)).toBeVisible();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

const heard = (page: Page) => messagesOf(page).locator('[data-speaking="true"]');

test('the sentence being spoken is highlighted, one after another, then the highlight goes', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.highlight);
  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Hello Sam');
  await pressEnterToSend(page);

  await expect(heard(page)).toHaveText('Nice to meet you!');
  await expect(heard(page)).toHaveText('What do you like to do on weekends?');
  await expect(heard(page)).toHaveCount(0);
  // The whole reply is still the one message.
  await expect(messagesOf(page).locator('[data-author="partner"]').last()).toContainText(
    'Nice to meet you! What do you like to do on weekends?',
  );
});

test('the partner voice switch off gives text only and survives a reload', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.voiceOff);
  const voice = page.getByRole('switch', { name: 'Giọng nói của bạn AI' });
  await expect(voice).toBeChecked();
  await voice.click();
  await expect(voice).not.toBeChecked();

  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Hello Sam');
  await pressEnterToSend(page);
  const reply = messagesOf(page).locator('[data-author="partner"]').last();
  await expect(reply).toContainText('What do you like to do on weekends?');
  await expect(messagesOf(page).locator('[data-speaking]')).toHaveCount(0);

  await page.reload();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(page.getByRole('switch', { name: 'Giọng nói của bạn AI' })).not.toBeChecked();
});

test('the opener waits behind a play control until the first click', async ({ page, context }) => {
  const id = SESSIONS.opener.id;
  await page.addInitScript((sessionId) => {
    window.sessionStorage.setItem('echo.speakOpener', sessionId);
    // The test browser lets sound play at once; make it behave like a real one, which keeps the
    // audio context suspended until the learner clicks (autoplay policy).
    let clicked = false;
    window.addEventListener('pointerdown', () => (clicked = true), { capture: true });
    const Real = window.AudioContext;
    let locked = true;
    class LockedAudioContext extends Real {
      override get state() {
        return locked ? 'suspended' : super.state;
      }
      override resume() {
        if (!clicked) return new Promise<void>(() => undefined);
        locked = false;
        return super.resume();
      }
    }
    window.AudioContext = LockedAudioContext;
  }, id);
  const clip = silentWav();
  await openConversation(page, context, SESSIONS.opener, [
    { index: 0, text: "Hi, I'm Sam! It's nice to meet you.", audioBase64: clip, mime: 'audio/wav' },
    { index: 1, text: "How's your day going so far?", audioBase64: clip, mime: 'audio/wav' },
  ]);

  const play = page.getByRole('button', { name: 'Nhấn để nghe bạn AI nói' });
  await expect(play).toBeVisible();
  await expect(heard(page)).toHaveCount(0); // nothing is heard before the click
  await play.click();
  await expect(play).toBeHidden();
  await expect(heard(page)).toHaveText("Hi, I'm Sam! It's nice to meet you.");
  await expect(heard(page)).toHaveText("How's your day going so far?");
  await expect(heard(page)).toHaveCount(0);
});

test('a sentence that could not be spoken is marked once and the reply carries on', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.noAudio);
  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Hello Sam trigger:no-audio');
  await pressEnterToSend(page);

  await expect(page.getByTestId('no-audio-mark')).toHaveCount(1);
  await expect(page.getByText(/Chưa phát được giọng nói của bạn AI/)).toBeVisible();
  await expect(messagesOf(page).locator('[data-author="partner"]').last()).toContainText(
    'What do you like to do on weekends?',
  );
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

test('with two tabs on one conversation only the tab that sent the turn speaks', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.room);
  const other = await context.newPage();
  await openConversation(other, context, SESSIONS.room);

  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Hello Sam');
  await pressEnterToSend(page);

  await expect(heard(page)).toHaveText('Nice to meet you!');
  // The other tab shows the same reply as text and never highlights or plays anything.
  await expect(heard(other)).toHaveCount(0);
  await expect(messagesOf(other).locator('[data-author="partner"]').last()).toContainText(
    'What do you like to do on weekends?',
  );
  await expect(heard(other)).toHaveCount(0);
  await other.unrouteAll({ behavior: 'ignoreErrors' });
  await other.close();
});

async function holdToSpeak(page: Page): Promise<void> {
  await pressSpeak(page);
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(700);
  await page.mouse.up();
}

test('not understood: a temporary notice is shown and spoken, nothing is stored, a reload clears it', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    // Counts the sounds that really start, so "spoken" can be checked.
    const w = window as unknown as { __started: number };
    w.__started = 0;
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...args) {
      w.__started += 1;
      return start.apply(this, args);
    };
  });
  await openConversation(page, context, SESSIONS.repeat);
  await fetch(`${MOCK_SOCKET}/__repeat?session=${SESSIONS.repeat.id}&count=3`);

  await holdToSpeak(page);
  const notice = page.getByTestId('repeat-notice');
  await expect(notice).toContainText("Sorry, I didn't catch that");
  await expect(notice).toContainText('không được lưu');
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveCount(0);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __started: number }).__started))
    .toBeGreaterThan(0);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled(); // free to try again

  await holdToSpeak(page);
  await expect(notice).toHaveAttribute('data-attempts', '2');
  await holdToSpeak(page);
  await expect(notice).toHaveAttribute('data-attempts', '3');
  await expect(notice).toContainText('moving closer to the microphone');

  await page.reload();
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
  await expect(page.getByTestId('repeat-notice')).toHaveCount(0);
  await expect(messagesOf(page).locator('[data-author]')).toHaveCount(1); // only the opener
});

test('speaking clearly after a request to repeat continues normally and removes the notice', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.repeatThenOk);
  await fetch(`${MOCK_SOCKET}/__repeat?session=${SESSIONS.repeatThenOk.id}&count=1`);
  await holdToSpeak(page);
  await expect(page.getByTestId('repeat-notice')).toBeVisible();

  await holdToSpeak(page);
  await expect(messagesOf(page).locator('[data-author="learner"]')).toHaveText(
    new RegExp(TRANSCRIPT),
  );
  await expect(page.getByTestId('repeat-notice')).toHaveCount(0);
  await expect(
    messagesOf(page)
      .locator('[data-author="partner"]')
      .getByText(/What do you like to do/),
  ).toBeVisible();
});

// T069 (feature 004, US4): cutting in while the partner speaks. The mock gateway answers "long
// story" with a slow reply, one silent clip per sentence.

/** Counts the sounds started and stopped on the page, so a test can see that sound really stops. */
async function countSounds(page: Page) {
  await page.addInitScript(() => {
    const sounds = { started: 0, stopped: 0 };
    (window as unknown as { __sounds: typeof sounds }).__sounds = sounds;
    const { start, stop } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      sounds.started += 1;
      return start.apply(this, args);
    };
    AudioBufferSourceNode.prototype.stop = function (...args) {
      sounds.stopped += 1;
      return stop.apply(this, args);
    };
  });
  return () =>
    page.evaluate(
      () => (window as unknown as { __sounds: { started: number; stopped: number } }).__sounds,
    );
}

async function startLongStory(page: Page) {
  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('tell me a long story');
  await pressEnterToSend(page);
  await expect(heard(page)).toBeVisible(); // the partner is speaking
}

test('pressing the speak button while the partner speaks stops the voice and starts recording', async ({
  page,
  context,
}) => {
  const sounds = await countSounds(page);
  await openConversation(page, context, SESSIONS.interruptSpeak);
  await startLongStory(page);
  expect((await sounds()).started).toBeGreaterThan(0);

  // Usable while the partner answers.
  await pressSpeak(page);

  // SC-004: the sound stops within 0.5 s of the press, and recording starts.
  await expect(heard(page)).toHaveCount(0, { timeout: 500 });
  expect((await sounds()).stopped).toBeGreaterThan(0);
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(900);
  await page.mouse.up();

  // The reply so far is kept as stopped, and the recording is answered as a new turn.
  const partner = messagesOf(page).locator('[data-author="partner"]');
  await expect(partner.filter({ hasText: 'Đã dừng' })).toHaveCount(1);
  await expect(partner.filter({ hasText: /Once upon a time/ })).toHaveCount(1);
  await expect(messagesOf(page).locator('[data-author="learner"]').last()).toHaveText(
    new RegExp(TRANSCRIPT),
  );
  await expect(partner.getByText(/What do you like to do on weekends\?/)).toBeVisible();
});

test('Stop while the partner speaks silences the voice and keeps the reply as stopped', async ({
  page,
  context,
}) => {
  const sounds = await countSounds(page);
  await openConversation(page, context, SESSIONS.interruptStop);
  await startLongStory(page);

  await page.getByRole('button', { name: 'Dừng' }).click();
  await expect(heard(page)).toHaveCount(0, { timeout: 500 });
  expect((await sounds()).stopped).toBeGreaterThan(0);

  const partner = messagesOf(page).locator('[data-author="partner"]');
  await expect(partner.filter({ hasText: 'Đã dừng' })).toHaveCount(1);
  // The rest of the story is never spoken or written.
  await page.waitForTimeout(800);
  await expect(partner.filter({ hasText: /What would you do next/ })).toHaveCount(0);
  await expect(heard(page)).toHaveCount(0);
  await expect(page.getByLabel('Tin nhắn của bạn')).toBeEnabled();
});

// T075 (feature 004, US5): choose the voice and speed on the conversation screen (with a sample),
// see the same values on the profile page; "listen again" on a reply of an ended conversation.

/** The profile the mock gateway keeps: refresh, `PATCH /api/users/me` and the voice sample. */
async function mockProfileAndSpeech(page: Page, replay: object[] = []) {
  const profile = { ...LEARNER.profile };
  const seen = { patches: [] as object[], samples: [] as object[], replays: 0 };
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    const me: Me = { ...LEARNER, profile };
    if (pathname === '/api/auth/refresh') {
      return route.fulfill({
        status: 200,
        headers: CORS,
        json: { accessToken: 'token', user: me },
      });
    }
    if (pathname === '/api/users/me' && req.method() === 'PATCH') {
      const changes = req.postDataJSON() as object;
      seen.patches.push(changes);
      Object.assign(profile, changes);
      return route.fulfill({ status: 200, headers: CORS, json: { ...LEARNER, profile } });
    }
    if (pathname === '/api/speech/tts') {
      seen.samples.push(req.postDataJSON() as object);
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'audio/wav' },
        body: Buffer.from(silentWav(), 'base64'),
      });
    }
    if (pathname.endsWith('/speech') && replay.length > 0) {
      seen.replays += 1;
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'application/x-ndjson' },
        body: replay.map((line) => JSON.stringify(line)).join('\n') + '\n',
      });
    }
    return route.fallback();
  });
  return seen;
}

test('play a voice sample, choose the other voice and slow speed, the profile shows the same', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.voiceControls);
  const seen = await mockProfileAndSpeech(page);

  await page.getByRole('button', { name: 'Giọng và tốc độ' }).click();
  const panel = page.getByRole('group', { name: 'Giọng và tốc độ của bạn AI' });
  await expect(panel.getByRole('radio', { name: /Heart/ })).toBeChecked();

  // The sample is heard before choosing, in the speed chosen now.
  await panel.getByRole('button', { name: /Nghe thử Michael/ }).click();
  await expect.poll(() => seen.samples.length).toBe(1);
  expect(seen.samples[0]).toMatchObject({ voice: 'am_michael', speed: 'normal' });

  // The choice shows once the profile is saved (the radios show the saved values).
  await panel.getByRole('radio', { name: /Michael/ }).click();
  await expect(panel.getByRole('radio', { name: /Michael/ })).toBeChecked();
  await expect(panel.getByText(/Đã lưu/)).toBeVisible();
  await panel.getByRole('radio', { name: /Chậm/ }).click();
  await expect(panel.getByRole('radio', { name: /Chậm/ })).toBeChecked();
  await expect.poll(() => seen.patches.length).toBe(2);
  expect(seen.patches).toEqual([{ preferredVoice: 'am_michael' }, { speechRate: 'slow' }]);

  // A message still works, then the profile page (after a reload) has the same two values.
  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Hello Sam');
  await pressEnterToSend(page);
  await expect(messagesOf(page).locator('[data-author="partner"]').last()).toContainText(
    /What do you like to do on weekends\?/,
  );
  await page.goto('/settings');
  await expect(page.getByRole('radio', { name: /Michael/ })).toBeChecked();
  await expect(page.getByRole('radio', { name: /Chậm/ })).toBeChecked();
});

test('listen again on a reply of an ended conversation speaks it sentence by sentence', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.history);
  const sentences = ["Hi, I'm Sam!", "It's nice to meet you.", "How's your day going so far?"];
  const seen = await mockProfileAndSpeech(
    page,
    sentences.map((text, index) => ({
      index,
      text,
      audioBase64: silentWav(),
      mime: 'audio/wav',
    })),
  );
  const partner = messagesOf(page).locator('[data-author="partner"]').first();
  await partner.getByRole('button', { name: 'Nghe lại câu trả lời này' }).click();
  await expect(heard(page)).toHaveText(sentences[0] ?? '');
  await expect(heard(page)).toHaveText(sentences[1] ?? '');
  await expect(heard(page)).toHaveCount(0);
  expect(seen.replays).toBe(1);
  // The conversation is unchanged: still one message, no new turn.
  await expect(messagesOf(page).locator('[data-author]')).toHaveCount(1);
});

// T080 (feature 004, US6): hide the subtitles of the partner's replies; own messages stay.

test('hiding subtitles keeps the voice and hides only the partner text, and survives a reload', async ({
  page,
  context,
}) => {
  await openConversation(page, context, SESSIONS.subtitles);
  const partner = messagesOf(page).locator('[data-author="partner"]');
  const learner = messagesOf(page).locator('[data-author="learner"]');
  const switchOf = () => page.getByRole('switch', { name: 'Phụ đề lời của bạn AI' });
  await expect(switchOf()).toBeChecked();
  await expect(partner.first()).toContainText("Hi, I'm Sam!"); // on by default

  await switchOf().click();
  await expect(switchOf()).not.toBeChecked();
  await expect(partner.first()).not.toContainText("Hi, I'm Sam!"); // the earlier reply too

  // A spoken reply arrives: the voice plays, there is no text for it, the learner text stays.
  const box = page.getByLabel('Tin nhắn của bạn');
  await box.fill('Hello Sam');
  await pressEnterToSend(page);
  await expect(messagesOf(page).locator('[data-hidden-speaking="true"]')).toBeVisible();
  await expect(messagesOf(page).locator('[data-hidden-speaking="false"]')).toHaveCount(2);
  await expect(learner.last()).toContainText('Hello Sam'); // own text is never hidden
  await expect(partner.last()).not.toContainText('weekends');
  await expect(partner.getByTestId('hidden-text')).toHaveCount(2);

  // "Hiện chữ" shows one reply; the switch shows all of them again.
  await partner.last().getByRole('button', { name: 'Hiện chữ' }).click();
  await expect(partner.last()).toContainText(/What do you like to do on weekends\?/);
  await expect(partner.first()).not.toContainText("Hi, I'm Sam!");
  await switchOf().click();
  await expect(partner.first()).toContainText("Hi, I'm Sam!");
  await expect(partner.getByTestId('hidden-text')).toHaveCount(0);

  // Hidden again, the choice is still there after a reload.
  await switchOf().click();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Phụ đề lời của bạn AI' })).not.toBeChecked();
  await expect(partner.first()).not.toContainText("Hi, I'm Sam!");
  await expect(partner.getByTestId('hidden-text')).toHaveCount(1);
});

// T087 (feature 004, US7): play the learner's own voice from History, delete all recordings with a
// confirmation, and storage off means no control.

const SPOKEN = 'I went to the market yesterday.';

/** An ended conversation whose learner message was spoken; `kept` = its recording is stored. */
const spokenSession = (id: string, kept: boolean): SessionDetail => {
  const base = SESSIONS.history;
  const message = session(id).messages[0];
  if (!message) throw new Error('no message');
  return {
    ...base,
    id,
    messages: [
      message,
      {
        ...message,
        id: `${id.slice(0, 24)}000000000002`,
        seq: 2,
        author: 'learner',
        content: SPOKEN,
        hasRecording: kept,
        audioDurationMs: 2300,
        corrections: [],
        videos: [],
        videoOffer: null,
        images: [],
        imageStep: null,
      },
    ],
  };
};

/** History page, the conversation behind it and the recording routes, with a recording store. */
async function mockHistory(page: Page, context: BrowserContext, detail: SessionDetail) {
  await context.addCookies([{ name: 'el_session', value: '1', url: ORIGIN }]);
  const state = { kept: detail.messages.some((m) => m.hasRecording), audioCalls: 0, deletes: 0 };
  await page.route('http://gateway.test/socket.io/**', async (route) => {
    const url = route.request().url().replace('http://gateway.test', MOCK_SOCKET);
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  await page.route('**/api/**', async (route) => {
    const req = route.request();
    const { pathname } = new URL(req.url());
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: CORS });
    if (pathname === '/api/auth/refresh') {
      const body: AuthResponse = { accessToken: 'token', user: LEARNER };
      return route.fulfill({ status: 200, headers: CORS, json: body });
    }
    if (pathname === '/api/sessions') {
      const summary = { ...detail, messages: undefined }; // the list has no messages
      return route.fulfill({
        status: 200,
        headers: CORS,
        json: { items: [summary], page: 1, pageSize: 20, total: 1 },
      });
    }
    if (pathname === `/api/sessions/${detail.id}`) {
      const messages = detail.messages.map((m) => ({
        ...m,
        hasRecording: m.hasRecording && state.kept,
      }));
      return route.fulfill({ status: 200, headers: CORS, json: { ...detail, messages } });
    }
    if (pathname.endsWith('/audio')) {
      state.audioCalls += 1;
      if (!state.kept) return route.fulfill({ status: 404, headers: CORS, json: {} });
      return route.fulfill({
        status: 200,
        headers: { ...CORS, 'content-type': 'audio/wav' },
        body: Buffer.from(silentWav(), 'base64'),
      });
    }
    if (pathname === '/api/recordings' && req.method() === 'DELETE') {
      state.deletes += 1;
      state.kept = false;
      return route.fulfill({ status: 204, headers: CORS });
    }
    return route.fulfill({ status: 404, headers: CORS, json: {} });
  });
  return state;
}

const ownVoice = (page: Page) => page.getByRole('button', { name: 'Nghe lại giọng của bạn' });

test('play my own voice from History, then delete all recordings: control gone, transcript stays', async ({
  page,
  context,
}) => {
  const detail = spokenSession('a1000000-0000-4000-8000-000000000012', true);
  const state = await mockHistory(page, context, detail);

  await page.goto('/history');
  await page.getByRole('link', { name: /Trò chuyện tự do/ }).click();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toContainText(SPOKEN);
  await expect(ownVoice(page)).toHaveCount(1); // only the spoken learner message has one
  await ownVoice(page).click();
  await expect.poll(() => state.audioCalls).toBe(1);
  await expect(page.getByRole('button', { name: 'Dừng nghe giọng của bạn' })).toBeVisible();

  // Back to History: delete everything, after a confirmation.
  await page.goto('/history');
  await page.getByRole('button', { name: 'Xoá tất cả bản ghi giọng của tôi' }).click();
  const dialog = page.getByRole('dialog', { name: 'Xoá tất cả bản ghi giọng?' });
  await dialog.getByRole('button', { name: 'Giữ lại' }).click(); // cancel: nothing is deleted
  expect(state.deletes).toBe(0);
  await page.getByRole('button', { name: 'Xoá tất cả bản ghi giọng của tôi' }).click();
  await dialog.getByRole('button', { name: 'Xoá tất cả' }).click();
  await expect(page.getByText(/Đã xoá các bản ghi giọng/)).toBeVisible();
  expect(state.deletes).toBe(1);

  await page.getByRole('link', { name: /Trò chuyện tự do/ }).click();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toContainText(SPOKEN);
  await expect(ownVoice(page)).toHaveCount(0);
});

test('with recording storage off a spoken message has no own-voice control', async ({
  page,
  context,
}) => {
  const detail = spokenSession('a1000000-0000-4000-8000-000000000013', false);
  const state = await mockHistory(page, context, detail);
  await page.goto('/history');
  await page.getByRole('link', { name: /Trò chuyện tự do/ }).click();
  await expect(messagesOf(page).locator('[data-author="learner"]')).toContainText(SPOKEN);
  await expect(ownVoice(page)).toHaveCount(0);
  expect(state.audioCalls).toBe(0);
});

test('a recording that has expired answers 404 and its control disappears', async ({
  page,
  context,
}) => {
  const detail = spokenSession('a1000000-0000-4000-8000-000000000014', true);
  const state = await mockHistory(page, context, detail);
  await page.goto('/history');
  await page.getByRole('link', { name: /Trò chuyện tự do/ }).click();
  await expect(ownVoice(page)).toHaveCount(1);
  state.kept = false; // the object expired after the page was loaded
  await ownVoice(page).click();
  await expect(ownVoice(page)).toHaveCount(0);
});

// T103 (feature 004): screenshots for the report, written only with CAPTURE_FIGURES=1:
//   CAPTURE_FIGURES=1 npx playwright test e2e/voice.spec.ts -g "figure"   (from apps/web)
const FIGURES = '../../docs/report/figures';
const figure = process.env.CAPTURE_FIGURES ? test : test.skip;

figure('figure: recording indicator while the button is held', async ({ page, context }) => {
  await openConversation(page, context, SESSIONS.speak);
  await pressSpeak(page);
  await expect(page.getByRole('status', { name: 'Đang ghi âm' })).toBeVisible();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${FIGURES}/004-recording-indicator.png` });
  await page.mouse.up();
});

figure(
  'figure: subtitles with the sentence being spoken highlighted',
  async ({ page, context }) => {
    await openConversation(page, context, SESSIONS.highlight);
    const composer = page.getByLabel('Tin nhắn của bạn');
    await composer.fill('Hello Sam');
    await pressEnterToSend(page);
    await expect(heard(page)).toHaveText('Nice to meet you!');
    await page.screenshot({ path: `${FIGURES}/004-subtitles-highlight.png` });
  },
);

figure('figure: the "please say that again" notice', async ({ page, context }) => {
  await openConversation(page, context, SESSIONS.repeat);
  await fetch(`${MOCK_SOCKET}/__repeat?session=${SESSIONS.repeat.id}&count=3`);
  await holdToSpeak(page);
  await expect(page.getByTestId('repeat-notice')).toContainText("Sorry, I didn't catch that");
  await page.screenshot({ path: `${FIGURES}/004-repeat-notice.png` });
});

figure('figure: the voice and speed menu', async ({ page, context }) => {
  await openConversation(page, context, SESSIONS.voiceControls);
  await mockProfileAndSpeech(page);
  await page.getByRole('button', { name: 'Giọng và tốc độ' }).click();
  await expect(page.getByRole('group', { name: 'Giọng và tốc độ của bạn AI' })).toBeVisible();
  await page.screenshot({ path: `${FIGURES}/004-voice-menu.png` });
});
