import {
  InMemoryMessageRepository,
  InMemoryMessageVideoRepository,
  InMemorySessionRepository,
  InMemoryStore,
} from './support/in-memory-repositories';
import { messageVideoContract } from './support/message-video-contract';

// T013 (feature 006, data-model.md message_videos): the contract on the in-memory adapter that
// the HTTP tests use. The same checks run on PostgreSQL in message-video.int-spec.ts.
describe('MessageVideoRepository (in memory)', () => {
  messageVideoContract(() => {
    const store = new InMemoryStore();
    const sessions = new InMemorySessionRepository(store);
    const messages = new InMemoryMessageRepository(store);
    return {
      repository: new InMemoryMessageVideoRepository(store),
      async partnerMessage() {
        const userId = crypto.randomUUID();
        const session = await sessions.create({
          userId,
          mode: 'free',
          cefrLevel: 'B1',
          promptVersion: 'free@7',
        });
        const message = await messages.append(session.id, {
          author: 'partner',
          content: 'Would you like to watch a short video?',
          state: 'complete',
          videoOfferTopic: 'how pho is made',
        });
        return { userId, sessionId: session.id, messageId: message.id };
      },
    };
  });

  it('keeps the offer topic on the partner message', async () => {
    const store = new InMemoryStore();
    const session = await new InMemorySessionRepository(store).create({
      userId: crypto.randomUUID(),
      mode: 'free',
      cefrLevel: 'B1',
      promptVersion: 'free@7',
    });
    const messages = new InMemoryMessageRepository(store);
    const offered = await messages.append(session.id, {
      author: 'partner',
      content: 'Want to watch a video?',
      state: 'complete',
      videoOfferTopic: 'sushi',
    });
    const plain = await messages.append(session.id, {
      author: 'learner',
      content: 'Yes',
      state: 'complete',
    });
    expect(offered.videoOfferTopic).toBe('sushi');
    expect(plain.videoOfferTopic).toBeNull();
    expect((await messages.recent(session.id, 5)).map((m) => m.videoOfferTopic)).toEqual([
      'sushi',
      null,
    ]);
  });
});
