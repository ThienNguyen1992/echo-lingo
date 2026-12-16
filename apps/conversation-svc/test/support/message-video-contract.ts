import { randomUUID } from 'node:crypto';

import type {
  MessageVideoRepository,
  NewMessageVideo,
} from '../../src/persistence/message-video.repository';

/** What a repository under test must give the contract: a way to make a session with a partner message. */
export interface VideoFixture {
  repository: MessageVideoRepository;
  /** A session of a new learner with one partner message; returns their ids. */
  partnerMessage(): Promise<{ userId: string; sessionId: string; messageId: string }>;
}

async function saveOne(repository: MessageVideoRepository, item: NewMessageVideo) {
  const [saved] = await repository.saveAll([item]);
  if (!saved) throw new Error('the card was not saved');
  return saved;
}

export function card(
  messageId: string,
  position: number,
  videoId = `vid${position}`,
): NewMessageVideo {
  return {
    messageId,
    position,
    videoId,
    title: `Title ${position}`,
    channel: 'A Channel',
    durationSec: 240 + position,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
    hasCaptions: position % 2 === 0,
    description: 'About the video',
  };
}

/**
 * The behaviour every MessageVideoRepository must have (feature 006, data-model.md message_videos);
 * run against the in-memory adapter in the unit tests and against PostgreSQL in the int-spec.
 */
export function messageVideoContract(make: () => Promise<VideoFixture> | VideoFixture): void {
  let fixture: VideoFixture;
  beforeEach(async () => {
    fixture = await make();
  });

  it('saves the cards of a message and reads them back by position', async () => {
    const { repository, partnerMessage } = fixture;
    const { messageId } = await partnerMessage();
    const saved = await repository.saveAll([
      card(messageId, 1),
      card(messageId, 0),
      card(messageId, 2),
    ]);
    expect(saved.map((row) => row.position)).toEqual([1, 0, 2]);
    expect(saved[0]).toMatchObject({ followedUpAt: null, videoId: 'vid1', hasCaptions: false });
    const cards = await repository.cardsOfMessages([messageId, randomUUID()]);
    expect([...cards.keys()]).toEqual([messageId]);
    expect(cards.get(messageId)?.map((row) => row.position)).toEqual([0, 1, 2]);
  });

  it('skips a (message, position) pair that already exists, as a retried turn would send it', async () => {
    const { repository, partnerMessage } = fixture;
    const { messageId } = await partnerMessage();
    await repository.saveAll([card(messageId, 0, 'first')]);
    const again = await repository.saveAll([card(messageId, 0, 'second'), card(messageId, 1)]);
    expect(again.map((row) => row.position)).toEqual([1]);
    expect((await repository.cardsOfMessages([messageId])).get(messageId)?.[0]?.videoId).toBe(
      'first',
    );
  });

  it('saves nothing for nothing', async () => {
    expect(await fixture.repository.saveAll([])).toEqual([]);
    expect((await fixture.repository.cardsOfMessages([])).size).toBe(0);
  });

  it('finds a card only through its own learner, session, message and video', async () => {
    const { repository, partnerMessage } = fixture;
    const mine = await partnerMessage();
    const theirs = await partnerMessage();
    await repository.saveAll([card(mine.messageId, 0, 'wanted')]);
    const found = await repository.findCard(mine.userId, mine.sessionId, mine.messageId, 'wanted');
    expect(found?.videoId).toBe('wanted');
    expect(
      await repository.findCard(theirs.userId, mine.sessionId, mine.messageId, 'wanted'),
    ).toBeNull();
    expect(
      await repository.findCard(mine.userId, theirs.sessionId, mine.messageId, 'wanted'),
    ).toBeNull();
    expect(
      await repository.findCard(mine.userId, mine.sessionId, theirs.messageId, 'wanted'),
    ).toBeNull();
    expect(
      await repository.findCard(mine.userId, mine.sessionId, mine.messageId, 'other'),
    ).toBeNull();
  });

  cardIdContract(() => fixture);
  followUpContract(() => fixture);
}

/** The once-only follow-up of a card (FR-019, FR-021). */
function followUpContract(fixtureOf: () => VideoFixture): void {
  it('marks the follow-up once: true for the first caller, false after (FR-019, FR-021)', async () => {
    const { repository, partnerMessage } = fixtureOf();
    const { userId, sessionId, messageId } = await partnerMessage();
    const saved = await saveOne(repository, card(messageId, 0, 'watched'));
    const when = new Date('2026-12-16T10:00:00.000Z');
    expect(await repository.markFollowedUp(saved.id, when)).toBe(true);
    expect(await repository.markFollowedUp(saved.id, new Date())).toBe(false);
    const reread = await repository.findCard(userId, sessionId, messageId, 'watched');
    expect(reread?.followedUpAt?.toISOString()).toBe(when.toISOString());
  });

  it('lets only one of two simultaneous follow-ups win', async () => {
    const { repository, partnerMessage } = fixtureOf();
    const { messageId } = await partnerMessage();
    const saved = await saveOne(repository, card(messageId, 0));
    const results = await Promise.all([
      repository.markFollowedUp(saved.id, new Date()),
      repository.markFollowedUp(saved.id, new Date()),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
  });

  it('is false for a card that does not exist', async () => {
    expect(await fixtureOf().repository.markFollowedUp(randomUUID(), new Date())).toBe(false);
  });
}

/** The page shows a card before its message is stored, so the stored card keeps that id. */
function cardIdContract(fixtureOf: () => VideoFixture): void {
  it('keeps the id a card was shown with (the page has it before the message is stored)', async () => {
    const { repository, partnerMessage } = fixtureOf();
    const { messageId } = await partnerMessage();
    const id = randomUUID();
    const [saved] = await repository.saveAll([{ ...card(messageId, 0), id }]);
    expect(saved?.id).toBe(id);
    expect((await repository.cardsOfMessages([messageId])).get(messageId)?.[0]?.id).toBe(id);
  });
}
