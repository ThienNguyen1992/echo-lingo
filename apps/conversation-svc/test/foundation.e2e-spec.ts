import { FakeLlmProvider } from '../src/llm/fake-llm.provider';
import { LlmProvider } from '../src/llm/llm-provider';
import { ConversationModeRegistry } from '../src/modes/mode.registry';
import { MessageRepository } from '../src/persistence/message.repository';
import { SessionRepository } from '../src/persistence/session.repository';
import { PromptBundle } from '../src/prompts/prompt-bundle';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T013-T022 (feature 003): the foundation is wired in AppModule and the test app swaps in fakes.

describe('conversation-svc foundation', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp();
  });

  afterAll(async () => {
    await t.close();
  });

  it('wires the fake model, the modes and the prompt files', () => {
    expect(t.app.get(LlmProvider)).toBeInstanceOf(FakeLlmProvider);
    expect(t.app.get(ConversationModeRegistry).get('free').mode).toBe('free');
    expect(t.app.get(PromptBundle).has('persona')).toBe(true);
  });

  it('stores sessions and messages with per-session seq and owner filter', async () => {
    const sessions = t.app.get(SessionRepository);
    const messages = t.app.get(MessageRepository);
    const owner = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
    const other = '5a2d7c0e-1b3f-4e6a-8d9c-2f4b6a8c0e12';
    const session = {
      userId: owner,
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@1',
    } as const;
    const first = await sessions.create(session);
    const second = await sessions.create(session);

    await messages.append(first.id, { author: 'partner', content: 'Hi!', state: 'complete' });
    const learner = await messages.append(first.id, {
      author: 'learner',
      content: 'Hello',
      state: 'complete',
    });
    expect(learner.seq).toBe(2);
    expect((await messages.recent(first.id, 1)).map((m) => m.content)).toEqual(['Hello']);
    expect(await sessions.incrementTurnCount(first.id)).toBe(1);

    expect(await sessions.findOwned(first.id, other)).toBeNull();
    const page = await sessions.listOwned(owner, { skip: 0, take: 20 });
    expect(page.total).toBe(2);
    expect(page.items.map((s) => s.id)).toEqual([second.id, first.id]);
  });
});
