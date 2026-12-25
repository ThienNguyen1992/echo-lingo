import { randomUUID } from 'node:crypto';

import { InvalidMessageImage } from '../../src/persistence/message-image.repository';
import type {
  MessageImageRepository,
  NewMessageImage,
  NewStockImage,
} from '../../src/persistence/message-image.repository';

/** What a repository under test must give the contract: a way to make a session with messages. */
export interface ImageFixture {
  repository: MessageImageRepository;
  /** A session of a new learner; each call to `message` adds a message (partner by default). */
  session(): Promise<{
    userId: string;
    sessionId: string;
    message(author?: 'partner' | 'learner'): Promise<string>;
  }>;
}

export function stock(
  messageId: string,
  position: number,
  imageId = `img${position}`,
): NewStockImage {
  return {
    kind: 'stock',
    messageId,
    position,
    provider: position % 2 === 0 ? 'unsplash' : 'pexels',
    providerImageId: imageId,
    url: `https://images.unsplash.com/photo-${imageId}?w=1080`,
    thumbUrl: `https://images.unsplash.com/photo-${imageId}?w=400`,
    width: 4000,
    height: 2667,
    alt: `A photo number ${position}`,
    photographer: 'Lan Pham',
    photographerUrl: 'https://unsplash.com/@lanpham?utm_source=echolingo&utm_medium=referral',
    pageUrl: `https://unsplash.com/photos/${imageId}?utm_source=echolingo&utm_medium=referral`,
    subject: 'my khe beach',
    reportUrl: `https://api.unsplash.com/photos/${imageId}/download`,
  };
}

/**
 * The behaviour every MessageImageRepository must have (feature 007, data-model.md
 * message_images); run against the in-memory adapter in the unit tests and against PostgreSQL in
 * the int-spec, so both refuse and keep the same things.
 */
export function messageImageContract(make: () => Promise<ImageFixture> | ImageFixture): void {
  let fixture: ImageFixture;
  beforeEach(async () => {
    fixture = await make();
  });

  it('saves the pictures of a message and reads them back by position', async () => {
    const { repository, session } = fixture;
    const { message } = await session();
    const messageId = await message();
    const saved = await repository.saveAll([
      stock(messageId, 1),
      stock(messageId, 0),
      stock(messageId, 2),
    ]);
    expect(saved.map((row) => row.position)).toEqual([1, 0, 2]);
    expect(saved[0]).toMatchObject({ kind: 'stock', provider: 'pexels', providerImageId: 'img1' });
    const cards = await repository.cardsOfMessages([messageId, randomUUID()]);
    expect([...cards.keys()]).toEqual([messageId]);
    expect(cards.get(messageId)?.map((row) => row.position)).toEqual([0, 1, 2]);
  });

  it('keeps the id a picture was shown with, and gives one otherwise', async () => {
    const { repository, session } = fixture;
    const { message } = await session();
    const messageId = await message();
    const id = randomUUID();
    const [shown, plain] = await repository.saveAll([
      { ...stock(messageId, 0), id },
      stock(messageId, 1),
    ]);
    expect(shown?.id).toBe(id);
    expect(plain?.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  savingContract(() => fixture);
  sessionReadsContract(() => fixture);

  rulesContract(() => fixture);
}

/** What saving does with uploads, retries and nothing. */
function savingContract(fixtureOf: () => ImageFixture): void {
  it('keeps an upload as a mark with nothing about the photo (SD-15)', async () => {
    const { repository, session } = fixtureOf();
    const { message } = await session();
    const messageId = await message('learner');
    const [saved] = await repository.saveAll([{ kind: 'upload', messageId, position: 0 }]);
    expect(saved).toMatchObject({
      kind: 'upload',
      provider: null,
      providerImageId: null,
      url: null,
      thumbUrl: null,
      width: null,
      height: null,
      alt: null,
      photographer: null,
      photographerUrl: null,
      pageUrl: null,
      subject: null,
      reportUrl: null,
    });
  });

  it('skips a (message, position) pair that already exists, as a retried turn would send it', async () => {
    const { repository, session } = fixtureOf();
    const { message } = await session();
    const messageId = await message();
    await repository.saveAll([stock(messageId, 0, 'first')]);
    const again = await repository.saveAll([stock(messageId, 0, 'second'), stock(messageId, 1)]);
    expect(again.map((row) => row.position)).toEqual([1]);
    expect(
      (await repository.cardsOfMessages([messageId])).get(messageId)?.[0]?.providerImageId,
    ).toBe('first');
  });

  it('saves nothing for nothing', async () => {
    expect(await fixtureOf().repository.saveAll([])).toEqual([]);
    expect((await fixtureOf().repository.cardsOfMessages([])).size).toBe(0);
  });
}

/** What a session asks of its pictures: the photos already seen and the ones in front of the model. */
function sessionReadsContract(fixtureOf: () => ImageFixture): void {
  it("lists the photos already seen in a session, and only that session's", async () => {
    const { repository, session } = fixtureOf();
    const mine = await session();
    const theirs = await session();
    const first = await mine.message();
    const second = await mine.message();
    await repository.saveAll([stock(first, 0, 'a'), stock(first, 1, 'b')]);
    await repository.saveAll([stock(second, 0, 'c')]);
    await repository.saveAll([stock(await theirs.message(), 0, 'other')]);
    await repository.saveAll([
      { kind: 'upload', messageId: await mine.message('learner'), position: 0 },
    ]);
    const seen = await repository.seenOfSession(mine.sessionId);
    expect(seen.map((photo) => photo.providerImageId).sort()).toEqual(['a', 'b', 'c']);
    expect(seen.find((photo) => photo.providerImageId === 'b')).toEqual({
      provider: 'pexels',
      providerImageId: 'b',
    });
    expect(await repository.seenOfSession(randomUUID())).toEqual([]);
  });

  it('gives the stock pictures of the newest partner message that has some', async () => {
    const { repository, session } = fixtureOf();
    const { sessionId, message } = await session();
    expect(await repository.latestWithStock(sessionId)).toEqual([]);
    const old = await message();
    const newer = await message();
    await message();
    await repository.saveAll([stock(old, 0, 'old')]);
    await repository.saveAll([stock(newer, 1, 'n1'), stock(newer, 0, 'n0')]);
    const latest = await repository.latestWithStock(sessionId);
    expect(latest.map((row) => row.providerImageId)).toEqual(['n0', 'n1']);
  });

  it('does not count an upload as stock', async () => {
    const { repository, session } = fixtureOf();
    const { sessionId, message } = await session();
    await repository.saveAll([
      { kind: 'upload', messageId: await message('learner'), position: 0 },
    ]);
    expect(await repository.latestWithStock(sessionId)).toEqual([]);
  });
}

/** What the repository refuses and what it cuts (the same as the database's checks). */
function rulesContract(fixtureOf: () => ImageFixture): void {
  async function messageOf(): Promise<{ repository: MessageImageRepository; messageId: string }> {
    const { repository, session } = fixtureOf();
    return { repository, messageId: await (await session()).message() };
  }

  it.each([
    ['an address on another host', { url: 'https://example.com/a.jpg' }],
    ['a thumbnail on another host', { thumbUrl: 'https://plus.unsplash.com/a.jpg' }],
    ['an address that is not https', { url: 'http://images.unsplash.com/a.jpg' }],
    ['an address with a user name', { url: 'https://images.unsplash.com@evil.example/a.jpg' }],
    ['an address that is not an address', { url: 'nonsense' }],
    ['a service id with a slash', { providerImageId: 'a/b' }],
    ['a service id with a space', { providerImageId: 'a b' }],
    ['an empty service id', { providerImageId: '' }],
    ['a service id of 65 characters', { providerImageId: 'a'.repeat(65) }],
  ])('refuses %s', async (_name, change) => {
    const { repository, messageId } = await messageOf();
    await expect(
      repository.saveAll([{ ...stock(messageId, 0), ...change }]),
    ).rejects.toBeInstanceOf(InvalidMessageImage);
    expect((await repository.cardsOfMessages([messageId])).size).toBe(0);
  });

  it('refuses a fourth picture and a position outside 0 to 2', async () => {
    const { repository, messageId } = await messageOf();
    const four: NewMessageImage[] = [0, 1, 2, 3].map((position) => stock(messageId, position));
    await expect(repository.saveAll(four)).rejects.toBeInstanceOf(InvalidMessageImage);
    await expect(repository.saveAll([stock(messageId, 3)])).rejects.toBeInstanceOf(
      InvalidMessageImage,
    );
    await expect(repository.saveAll([stock(messageId, -1)])).rejects.toBeInstanceOf(
      InvalidMessageImage,
    );
    await expect(
      repository.saveAll([stock(messageId, 0), stock(messageId, 0, 'twice')]),
    ).rejects.toBeInstanceOf(InvalidMessageImage);
  });

  it('cuts the alt text to 200, the photographer to 120 and the subject to 80, and clears control characters', async () => {
    const { repository, messageId } = await messageOf();
    const [saved] = await repository.saveAll([
      {
        ...stock(messageId, 0),
        alt: `${'a'.repeat(250)}`,
        photographer: `Lan\u0000\nPham ${'x'.repeat(200)}`,
        subject: 's'.repeat(120),
      },
    ]);
    expect(saved?.alt).toHaveLength(200);
    expect(saved?.photographer).toHaveLength(120);
    expect(saved?.photographer?.startsWith('Lan Pham x')).toBe(true);
    expect(saved?.subject).toHaveLength(80);
  });
}
