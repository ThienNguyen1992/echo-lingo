import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  AVAILABLE_MODES,
  CLIENT_EVENTS,
  ClientPayloads,
  CONVERSATION_ERROR_CODES,
  CreateSessionRequest,
  IMAGE_ERROR_CODES,
  IMAGE_LIMITS,
  IMAGE_THEMES,
  ImageCandidate,
  ImageCard,
  ImageReportUrl,
  ImagesEvent,
  ImageSearchResult,
  ImageStep,
  ImageSubject,
  ImageUsage,
  Message,
  SERVER_EVENTS,
  ServerPayloads,
  TURN_STREAM_EVENTS,
  TurnRequest,
  TurnStreamEvent,
} from '../src/index.js';

// T002 (feature 007): shapes shared by media-svc, conversation-svc, the gateway and the web.

const SESSION_ID = '0b9f3c1e-8f5a-4c1e-9a65-1d1f9f2b7c11';
const MESSAGE_ID = '6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f';

function fixture(name: string): unknown {
  const file = join(import.meta.dirname, '..', 'fixtures', 'image', name);
  return JSON.parse(readFileSync(file, 'utf8'));
}

const stock = fixture('image-card-stock.json') as Record<string, unknown>;
const upload = fixture('image-card-upload.json') as Record<string, unknown>;
const search = fixture('image-search-result.json') as {
  images: Record<string, unknown>[];
};
const candidate = search.images[0] as Record<string, unknown>;

describe('ImageCard', () => {
  it('accepts a stock card and an upload card from the fixtures', () => {
    expect(ImageCard.parse(stock)).toEqual(stock);
    expect(ImageCard.parse(upload)).toEqual(upload);
  });

  it.each([
    ['a host that is not Unsplash or Pexels', { url: 'https://example.com/photo.jpg' }],
    ['an address that is not https', { url: 'http://images.unsplash.com/photo-1' }],
    ['a thumbnail on another host', { thumbUrl: 'https://i.ytimg.com/vi/x/hq.jpg' }],
    ['a photographer link on another site', { photographerUrl: 'https://example.com/@lan' }],
    ['a card that says it was not kept', { kept: false }],
    ['an alt text with a control character', { alt: 'beach\u0000' }],
    ['a photo narrower than 1000', { width: 800 }],
    ['an empty photographer', { photographer: '  ' }],
    ['a subject with a list in it', { subject: 'Eiffel Tower; Louvre' }],
  ])('refuses a stock card with %s', (_name, change) => {
    expect(ImageCard.safeParse({ ...stock, ...change }).success).toBe(false);
  });

  it('refuses an upload card that carries anything about the photo', () => {
    expect(ImageCard.safeParse({ ...upload, kept: true }).success).toBe(false);
    expect(ImageCard.safeParse({ ...upload, url: 'https://images.unsplash.com/x' }).data).toEqual(
      upload,
    );
    expect(ImageCard.safeParse({ id: upload.id, kind: 'upload' }).success).toBe(false);
  });

  it('never lets the report address through on a stock card', () => {
    const parsed = ImageCard.parse({
      ...stock,
      reportUrl: 'https://api.unsplash.com/photos/x/download',
    });
    expect(parsed).not.toHaveProperty('reportUrl');
  });
});

describe('ImagesEvent', () => {
  it('holds one to three cards', () => {
    expect(ImagesEvent.parse({ cards: [stock] }).cards).toHaveLength(1);
    expect(ImagesEvent.safeParse({ cards: [] }).success).toBe(false);
    expect(ImagesEvent.safeParse({ cards: [stock, stock, stock, stock] }).success).toBe(false);
    expect(IMAGE_LIMITS.MAX_PER_REPLY).toBe(3);
  });
});

describe('ImageCandidate and ImageSearchResult', () => {
  it('parses the search fixture, with and without a report address', () => {
    const result = ImageSearchResult.parse(search);
    expect(result.images).toHaveLength(2);
    expect(result.images[0]?.reportUrl).toBe('https://api.unsplash.com/photos/a1B2c3/download');
    expect(result.images[1]?.reportUrl).toBeUndefined();
  });

  it.each([
    ['a portrait photo', { width: 2000, height: 3000 }],
    ['a nearly square photo', { width: 2000, height: 1800 }],
    ['a report address on another host', { reportUrl: 'https://example.com/photos/a/download' }],
    [
      'a report address with another path',
      { reportUrl: 'https://api.unsplash.com/photos/a/likes' },
    ],
    ['an id with a slash', { imageId: 'a/b' }],
    ['an unknown provider', { provider: 'flickr' }],
  ])('refuses a candidate with %s', (_name, change) => {
    expect(ImageCandidate.safeParse({ ...candidate, ...change }).success).toBe(false);
  });

  it('allows an empty alt text and an empty list for "none"', () => {
    expect(ImageCandidate.safeParse({ ...candidate, alt: '' }).success).toBe(true);
    expect(ImageSearchResult.parse({ status: 'none', source: 'api', images: [] }).images).toEqual(
      [],
    );
  });

  it('holds at most ten candidates', () => {
    const many = Array.from({ length: 11 }, () => candidate);
    expect(ImageSearchResult.safeParse({ status: 'ok', source: 'api', images: many }).success).toBe(
      false,
    );
  });
});

describe('ImageSubject, ImageStep, themes, usage', () => {
  it('trims a subject and refuses an empty, long or listed one', () => {
    expect(ImageSubject.parse('  My Khe beach ')).toBe('My Khe beach');
    expect(ImageSubject.safeParse('   ').success).toBe(false);
    expect(ImageSubject.safeParse('x'.repeat(81)).success).toBe(false);
    expect(ImageSubject.safeParse('a; b').success).toBe(false);
  });

  it('has steps 1 to 4 only', () => {
    expect([0, 1, 4, 5].map((n) => ImageStep.safeParse(n).success)).toEqual([
      false,
      true,
      true,
      false,
    ]);
  });

  it('lists eight themes with Vietnamese labels', () => {
    expect(IMAGE_THEMES).toHaveLength(8);
    expect(IMAGE_THEMES.every((theme) => theme.labelVi.length > 0)).toBe(true);
  });

  it('parses the usage figures', () => {
    const usage = { day: '2026-12-17', searches: 7, cacheHits: 19, unsplash: 5, pexels: 2 };
    expect(ImageUsage.parse(usage)).toEqual(usage);
    expect(ImageUsage.safeParse({ ...usage, pexels: -1 }).success).toBe(false);
  });

  it('keeps the upload error codes in the conversation codes too', () => {
    for (const code of ['IMAGE_TOO_LARGE', 'IMAGE_UNSUPPORTED', 'IMAGE_UNREADABLE'] as const) {
      expect(IMAGE_ERROR_CODES[code]).toBe(code);
      expect(CONVERSATION_ERROR_CODES[code]).toBe(code);
    }
  });
});

describe('Message and sessions', () => {
  const message = {
    id: MESSAGE_ID,
    seq: 2,
    author: 'partner',
    content: 'This is My Khe beach.',
    state: 'complete',
    createdAt: '2026-12-17T10:00:00.000Z',
  };

  it('defaults to no pictures and no step, so old messages still parse', () => {
    const parsed = Message.parse(message);
    expect(parsed.images).toEqual([]);
    expect(parsed.imageStep).toBeNull();
  });

  it('carries cards and a step', () => {
    const parsed = Message.parse({ ...message, images: [stock], imageStep: 2 });
    expect(parsed.images).toHaveLength(1);
    expect(parsed.imageStep).toBe(2);
    expect(Message.safeParse({ ...message, imageStep: 5 }).success).toBe(false);
  });

  it('starts an Image talk with a theme, a surprise or the learner’s own photo', () => {
    for (const theme of ['markets', 'sports', 'surprise', 'own']) {
      expect(CreateSessionRequest.safeParse({ mode: 'image', theme }).success).toBe(true);
    }
    expect(CreateSessionRequest.safeParse({ mode: 'image', theme: 'cars' }).success).toBe(false);
    expect(CreateSessionRequest.safeParse({ mode: 'image' }).success).toBe(false);
    expect(AVAILABLE_MODES).toContain('image');
  });

  it('accepts advanceStep on a turn and refuses a wrong type', () => {
    expect(TurnRequest.parse({ text: 'hello', advanceStep: true }).advanceStep).toBe(true);
    expect(TurnRequest.safeParse({ text: 'hello', advanceStep: 'yes' }).success).toBe(false);
  });
});

describe('turn stream and socket events', () => {
  it('has the images stream event', () => {
    expect(TURN_STREAM_EVENTS.IMAGES).toBe('images');
    expect(TurnStreamEvent.safeParse({ event: 'images', data: { cards: [stock] } }).success).toBe(
      true,
    );
    expect(TurnStreamEvent.safeParse({ event: 'images', data: { cards: [] } }).success).toBe(false);
  });

  it('relays reply:images with the session id', () => {
    const schema = ServerPayloads[SERVER_EVENTS.REPLY_IMAGES];
    expect(schema.parse({ sessionId: SESSION_ID, cards: [stock, upload] }).cards).toHaveLength(2);
    expect(schema.safeParse({ cards: [stock] }).success).toBe(false);
  });

  it('checks image:upload: size, type and caption', () => {
    const schema = ClientPayloads[CLIENT_EVENTS.IMAGE_UPLOAD];
    const ok = { sessionId: SESSION_ID, image: new ArrayBuffer(1024), mime: 'image/jpeg' };
    expect(schema.safeParse(ok).success).toBe(true);
    expect(schema.safeParse({ ...ok, text: 'My dish', voice: false }).success).toBe(true);
    expect(schema.safeParse({ ...ok, image: new ArrayBuffer(0) }).success).toBe(false);
    expect(
      schema.safeParse({ ...ok, image: new ArrayBuffer(IMAGE_LIMITS.UPLOAD_MAX_BYTES + 1) })
        .success,
    ).toBe(false);
    expect(schema.safeParse({ ...ok, mime: 'image/gif' }).success).toBe(false);
    expect(schema.safeParse({ ...ok, mime: 'application/pdf' }).success).toBe(false);
    expect(schema.safeParse({ ...ok, text: 'x'.repeat(1001) }).success).toBe(false);
  });

  it('accepts advanceStep on turn:text', () => {
    const schema = ClientPayloads[CLIENT_EVENTS.TURN_TEXT];
    expect(schema.parse({ sessionId: SESSION_ID, text: 'ok', advanceStep: true }).advanceStep).toBe(
      true,
    );
  });

  it('no longer has the placeholder attachment:image event', () => {
    expect(Object.values(SERVER_EVENTS)).not.toContain('attachment:image');
  });
});

describe('ImageReportUrl on garbage', () => {
  it('refuses text that is not an address without throwing', () => {
    for (const value of ['nonsense', '', 'http://', '/photos/a/download']) {
      expect(ImageReportUrl.safeParse(value).success).toBe(false);
    }
  });
});
