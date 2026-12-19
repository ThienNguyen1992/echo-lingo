import {
  InMemoryMessageImageRepository,
  InMemoryMessageRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { messageImageContract } from './support/message-image-contract';

// T019 (feature 007, data-model.md message_images): the contract on the in-memory adapter that
// the HTTP tests use. The same checks run on PostgreSQL in message-image.int-spec.ts.
describe('MessageImageRepository (in memory)', () => {
  messageImageContract(() => {
    const store = new InMemoryStore();
    const sessions = new InMemorySessionRepository(store);
    const messages = new InMemoryMessageRepository(store);
    return {
      repository: new InMemoryMessageImageRepository(store),
      async session() {
        const userId = crypto.randomUUID();
        const session = await sessions.create({
          userId,
          mode: 'free',
          cefrLevel: 'B1',
          promptVersion: 'free@10',
        });
        return {
          userId,
          sessionId: session.id,
          async message(author: 'partner' | 'learner' = 'partner') {
            const row = await messages.append(session.id, {
              author,
              content: 'Look at this picture.',
              state: 'complete',
            });
            return row.id;
          },
        };
      },
    };
  });
});

describe('image step and theme on messages and sessions (in memory)', () => {
  it('keeps the Image talk step on a partner message and the theme on the session', async () => {
    const store = new InMemoryStore();
    const session = await new InMemorySessionRepository(store).create({
      userId: crypto.randomUUID(),
      mode: 'image',
      cefrLevel: 'B1',
      promptVersion: 'image@10',
      imageTheme: 'markets',
    });
    const messages = new InMemoryMessageRepository(store);
    const partner = await messages.append(session.id, {
      author: 'partner',
      content: 'What can you see?',
      state: 'complete',
      imageStep: 1,
    });
    const learner = await messages.append(session.id, {
      author: 'learner',
      content: 'A market.',
      state: 'complete',
    });
    expect(session.imageTheme).toBe('markets');
    expect(partner.imageStep).toBe(1);
    expect(learner.imageStep).toBeNull();
  });
});
