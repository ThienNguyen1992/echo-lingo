import { IMAGE_ID, IMAGE_LIMITS, IMAGE_HOSTS } from '@echo-lingo/contracts';
import type { ImageCandidate, ImageProvider } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { MessageImageRecord } from './records';

/** A stock photo to save under a partner message (the repository adds `createdAt`). */
export interface NewStockImage {
  kind: 'stock';
  messageId: string;
  position: number;
  /** The id the page already got in the `images` event (a turn shows pictures before the message is stored). */
  id?: string;
  provider: ImageProvider;
  providerImageId: string;
  url: string;
  thumbUrl: string;
  width: number;
  height: number;
  alt: string;
  photographer: string;
  photographerUrl: string;
  pageUrl: string;
  subject: string;
  reportUrl?: string | null;
}

/** The row of a stock photo shown under a partner message, saved with the card id the page already has. */
export function newStockImage(
  messageId: string,
  position: number,
  { id, subject, photo }: { id: string; subject: string; photo: ImageCandidate },
): NewStockImage {
  return {
    kind: 'stock',
    id,
    messageId,
    position,
    provider: photo.provider,
    providerImageId: photo.imageId,
    url: photo.url,
    thumbUrl: photo.thumbUrl,
    width: photo.width,
    height: photo.height,
    alt: photo.alt,
    photographer: photo.photographer,
    photographerUrl: photo.photographerUrl,
    pageUrl: photo.pageUrl,
    subject,
    reportUrl: photo.reportUrl ?? null,
  };
}

/** The mark of an uploaded photo under the learner message that carried it: nothing about the photo (SD-15). */
export interface NewUploadImage {
  kind: 'upload';
  messageId: string;
  position: number;
  id?: string;
}

export type NewMessageImage = NewStockImage | NewUploadImage;

/** The service's id of a photo already shown in a session (what "seen" means, research R4). */
export interface SeenImage {
  provider: ImageProvider;
  providerImageId: string;
}

/** A row the database would refuse: the address, the id or the number of pictures is not allowed. */
export class InvalidMessageImage extends Error {
  constructor(reason: string) {
    super(`message image rejected: ${reason}`);
    this.name = 'InvalidMessageImage';
  }
}

const TEXT_LIMITS = {
  alt: IMAGE_LIMITS.ALT_MAX,
  photographer: IMAGE_LIMITS.PHOTOGRAPHER_MAX,
  subject: IMAGE_LIMITS.SUBJECT_MAX,
} as const;

function onPhotoHost(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === 'https:' &&
      url.username === '' &&
      url.password === '' &&
      url.port === '' &&
      (IMAGE_HOSTS as readonly string[]).includes(url.hostname)
    );
  } catch {
    return false;
  }
}

/** Text of a service as stored: control characters become spaces, cut to the column's size. */
function clean(value: string, max: number): string {
  return [...value]
    .map((char) => (char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127 ? ' ' : char))
    .join('')
    .replaceAll(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/**
 * The rules of data-model.md `message_images` that belong to the application (the database has
 * the same ones as constraints): at most 3 pictures per message at positions 0–2 once each, the
 * two photo hosts only (the address is later used as a request target), a safe service id, and
 * texts cut to their columns. Shared by the Prisma and the in-memory adapters, so a test on one
 * is a test on the other. Throws `InvalidMessageImage`; returns the rows ready to store.
 */
export function prepareImages(items: NewMessageImage[]): NewMessageImage[] {
  const perMessage = new Map<string, Set<number>>();
  for (const item of items) {
    const positions = perMessage.get(item.messageId) ?? new Set<number>();
    if (
      !Number.isInteger(item.position) ||
      item.position < 0 ||
      item.position >= IMAGE_LIMITS.MAX_PER_REPLY
    ) {
      throw new InvalidMessageImage('position must be 0, 1 or 2');
    }
    if (positions.has(item.position) || positions.size >= IMAGE_LIMITS.MAX_PER_REPLY) {
      throw new InvalidMessageImage('at most 3 pictures per message');
    }
    positions.add(item.position);
    perMessage.set(item.messageId, positions);
  }
  return items.map((item) => (item.kind === 'upload' ? item : prepareStock(item)));
}

function prepareStock(item: NewStockImage): NewStockImage {
  if (!IMAGE_ID.test(item.providerImageId)) throw new InvalidMessageImage('unsafe photo id');
  if (!onPhotoHost(item.url) || !onPhotoHost(item.thumbUrl)) {
    throw new InvalidMessageImage('address is not on a photo host');
  }
  return {
    ...item,
    alt: clean(item.alt, TEXT_LIMITS.alt),
    photographer: clean(item.photographer, TEXT_LIMITS.photographer),
    subject: clean(item.subject, TEXT_LIMITS.subject),
  };
}

/**
 * Repository pattern (https://martinfowler.com/eaaCatalog/repository.html) for data-model.md
 * message_images (feature 007). Every read goes through a message or session id the caller
 * already got from an owned session, so a learner can never reach another learner's pictures.
 */
export abstract class MessageImageRepository {
  /**
   * Saves the pictures of one message (a stock row under a partner message, an upload mark under a
   * learner message); a (message, position) pair that already exists is skipped (a retried turn).
   * Returns the rows that were stored, in the order given. Throws `InvalidMessageImage`.
   */
  abstract saveAll(items: NewMessageImage[]): Promise<MessageImageRecord[]>;
  /** The pictures under each message, by position (messages without one are absent). */
  abstract cardsOfMessages(messageIds: string[]): Promise<Map<string, MessageImageRecord[]>>;
  /** Every stock photo of the session as `(provider, providerImageId)`: the photos already seen. */
  abstract seenOfSession(sessionId: string): Promise<SeenImage[]>;
  /** The stock rows of the newest partner message of the session that has some, by position; empty when none. */
  abstract latestWithStock(sessionId: string): Promise<MessageImageRecord[]>;
}

/** Adapter pattern: MessageImageRepository on the Prisma client. */
@Injectable()
export class PrismaMessageImageRepository extends MessageImageRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async saveAll(items: NewMessageImage[]): Promise<MessageImageRecord[]> {
    if (items.length === 0) return [];
    const rows = await this.prisma.messageImage.createManyAndReturn({
      data: prepareImages(items),
      skipDuplicates: true,
    });
    const byKey = new Map(rows.map((row) => [`${row.messageId}:${row.position}`, row]));
    return items.flatMap(
      (item) => byKey.get(`${item.messageId}:${item.position}`) ?? [],
    ) as MessageImageRecord[];
  }

  async cardsOfMessages(messageIds: string[]): Promise<Map<string, MessageImageRecord[]>> {
    const cards = new Map<string, MessageImageRecord[]>();
    if (messageIds.length === 0) return cards;
    const rows = await this.prisma.messageImage.findMany({
      where: { messageId: { in: messageIds } },
      orderBy: [{ messageId: 'asc' }, { position: 'asc' }],
    });
    for (const row of rows as MessageImageRecord[]) {
      cards.set(row.messageId, [...(cards.get(row.messageId) ?? []), row]);
    }
    return cards;
  }

  async seenOfSession(sessionId: string): Promise<SeenImage[]> {
    const rows = await this.prisma.messageImage.findMany({
      where: { kind: 'stock', message: { sessionId } },
      select: { provider: true, providerImageId: true },
      orderBy: { createdAt: 'asc' },
    });
    return rows.flatMap((row) =>
      row.provider && row.providerImageId
        ? [{ provider: row.provider as ImageProvider, providerImageId: row.providerImageId }]
        : [],
    );
  }

  async latestWithStock(sessionId: string): Promise<MessageImageRecord[]> {
    const newest = await this.prisma.message.findFirst({
      where: { sessionId, author: 'partner', images: { some: { kind: 'stock' } } },
      orderBy: { seq: 'desc' },
      select: { id: true },
    });
    if (!newest) return [];
    return (await this.prisma.messageImage.findMany({
      where: { messageId: newest.id, kind: 'stock' },
      orderBy: { position: 'asc' },
    })) as MessageImageRecord[];
  }
}
