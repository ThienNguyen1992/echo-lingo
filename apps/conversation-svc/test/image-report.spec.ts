import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { ImageCandidate } from '@echo-lingo/contracts';
import { SessionDetail, USER_ID_HEADER } from '@echo-lingo/contracts';
import type { HttpClient } from '@echo-lingo/nest-common';
import { Logger } from '@nestjs/common';
import request from 'supertest';

import { fakeCandidate } from '../src/images/fake-image.finder';
import { HttpImageFinder } from '../src/images/http-image.finder';

import { VideoTurns } from './support/video-turns';

// T071, T072 (feature 007, US6, FR-012): Unsplash use reports go once per shown Unsplash photo
// right after `images` is emitted, never for Pexels or uploads; a failing report changes nothing
// and logs no report address; `reportUrl` never appears in any SSE event or REST response.

const PHOTO_BYTES = readFileSync(join(__dirname, 'fixtures', 'images', 'small.jpg'));

function pexelsCandidate(subject: string): ImageCandidate {
  return {
    provider: 'pexels',
    imageId: '9000011',
    url: 'https://images.pexels.com/photos/9000011/pexels-photo-9000011.jpeg?w=1080',
    thumbUrl: 'https://images.pexels.com/photos/9000011/pexels-photo-9000011.jpeg?w=400',
    width: 1600,
    height: 1066,
    alt: `A photo of ${subject}`,
    photographer: 'An Nguyen',
    photographerUrl: 'https://www.pexels.com/@an-nguyen',
    pageUrl: 'https://www.pexels.com/photo/9000011/',
  };
}

describe('Unsplash use reporting (T071, T072)', () => {
  const v = new VideoTurns();
  beforeAll(() => v.start());
  afterAll(() => v.stop());
  beforeEach(() => {
    v.requests.length = 0;
    v.t.images.calls.length = 0;
    v.t.images.reported.length = 0;
    v.t.images.fetched.length = 0;
    v.t.images.outcome = undefined;
  });

  it('reports once per shown Unsplash photo after cards are emitted, never in events/responses', async () => {
    const sessionId = await v.session();
    const result = await v.turn(sessionId, "Let's talk about famous places in Paris.");

    expect(v.t.images.reported).toEqual([
      'https://api.unsplash.com/photos/eiffel-tower-1/download',
      'https://api.unsplash.com/photos/louvre-1/download',
      'https://api.unsplash.com/photos/arc-de-triomphe-1/download',
    ]);
    // Reload and a follow-up turn without new photos do not report again.
    await v.turn(sessionId, 'I want to visit the Louvre first.');
    expect(v.t.images.reported).toHaveLength(3);

    const res = await request(v.t.app.getHttpServer())
      .get(`/sessions/${sessionId}`)
      .set(USER_ID_HEADER, v.userId)
      .expect(200);
    const detail = SessionDetail.parse(res.body);
    for (const payload of [result.events, result.done, detail]) {
      const serialized = JSON.stringify(payload);
      expect(serialized).not.toContain('reportUrl');
      expect(serialized).not.toContain('api.unsplash.com');
    }
  });

  it('reports after the images event is emitted on the stream', async () => {
    const sessionId = await v.session();
    const seenAtReport: string[] = [];
    const spy = jest.spyOn(v.t.images, 'report').mockImplementation(async (url) => {
      seenAtReport.push(url);
    });
    try {
      const result = await v.turn(sessionId, 'I want to visit Da Nang.');
      expect(result.names).toContain('images');
      expect(seenAtReport).toEqual([fakeCandidate('My Khe beach', 1).reportUrl]);
    } finally {
      spy.mockRestore();
    }
  });

  it('never reports for Pexels photos or learner uploads', async () => {
    const sessionId = await v.session();
    v.t.images.outcome = ({ subject }) => ({ status: 'ok', images: [pexelsCandidate(subject)] });

    const pexelsTurn = await v.turn(sessionId, 'I want to visit Da Nang.');
    expect(pexelsTurn.done.images[0]?.kind).toBe('stock');
    expect(v.t.images.reported).toEqual([]);

    v.t.images.outcome = undefined;
    const uploadTurn = await v.upload(sessionId, PHOTO_BYTES, { text: 'My own photo' });
    expect(uploadTurn.status).toBe(200);
    expect(v.t.images.reported).toEqual([]);
  });

  it('ignores a failing report without changing the reply, and HttpImageFinder never logs the address', async () => {
    const sessionId = await v.session();
    const spy = jest
      .spyOn(v.t.images, 'report')
      .mockRejectedValue(new Error('report service down'));
    try {
      const result = await v.turn(sessionId, 'I want to visit Da Nang.');
      expect(result.done.state).toBe('complete');
      expect(result.done.images).toHaveLength(1);
      expect(result.text).toContain('Here you go!');
    } finally {
      spy.mockRestore();
    }

    const reportUrl = 'https://api.unsplash.com/photos/secret-photo-99/download';
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const http: HttpClient = {
      async send() {
        throw new Error('connect ECONNREFUSED');
      },
    };
    try {
      const finder = new HttpImageFinder(http, {
        MEDIA_SVC_URL: 'http://media-svc:4003',
        IMAGE_TOOL_TIMEOUT_MS: 2000,
      });
      await expect(finder.report(reportUrl)).resolves.toBeUndefined();
      const logged = warn.mock.calls.map((c) => String(c[0])).join('\n');
      expect(logged).toContain('photo report');
      expect(logged).not.toContain('secret-photo-99');
      expect(logged).not.toContain('api.unsplash.com');
    } finally {
      warn.mockRestore();
    }
  });
});
