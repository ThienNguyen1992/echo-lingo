import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  DOCUMENT_LIMITS,
  DocumentTopicDraft,
  ErrorResponse,
  Topic,
  TopicPage,
  USER_ID_HEADER,
} from '@echo-lingo/contracts';
import request from 'supertest';

import { StructuredLlm } from '../src/llm/structured-llm';
import { TopicsService } from '../src/topics/topics.service';

import { createTestApp } from './support/test-app';
import type { TestApp } from './support/test-app';

// T009 (feature 013, US1/US2/US3): POST /topics/drafts/from-document e2e with createTestApp & fake LLM.

const IMAGE_ONLY_PDF = join(__dirname, 'fixtures', 'documents', 'image-only.pdf');
const SAMPLE_DOCX = join(__dirname, 'fixtures', 'documents', 'sample.docx');

describe('POST /topics/drafts/from-document (e2e)', () => {
  let t: TestApp;

  beforeAll(async () => {
    t = await createTestApp({ TOPIC_GENERATIONS_PER_DAY: '2' });
  });

  afterAll(async () => {
    await t.close();
  });

  afterEach(() => jest.restoreAllMocks());

  const http = () => request(t.app.getHttpServer());

  it('refuses missing, invalid, oversize, unsupported and unreadable files without consuming the daily limit', async () => {
    const userId = randomUUID();

    const noFile = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .expect(400);
    expect(ErrorResponse.parse(noFile.body).code).toBe('DOCUMENT_MISSING');

    const badFields = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'no')
      .field('level', 'B1')
      .attach('document', Buffer.from('Enough readable text', 'utf8'), 'notes.txt')
      .expect(400);
    expect(ErrorResponse.parse(badFields.body).code).toBe('VALIDATION_FAILED');

    const tooLarge = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', Buffer.alloc(DOCUMENT_LIMITS.maxBytes + 1, 0x61), 'big.txt')
      .expect(413);
    expect(ErrorResponse.parse(tooLarge.body).code).toBe('DOCUMENT_TOO_LARGE');

    const fakeExe = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0xff, 0xfe]), 'fake.pdf')
      .expect(415);
    expect(ErrorResponse.parse(fakeExe.body).code).toBe('DOCUMENT_UNSUPPORTED');

    const imageOnly = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', readFileSync(IMAGE_ONLY_PDF), 'scan.pdf')
      .expect(422);
    expect(ErrorResponse.parse(imageOnly.body).code).toBe('DOCUMENT_UNREADABLE');

    expect(t.store.topicGenerations.filter((row) => row.userId === userId)).toHaveLength(0);
  });

  it('generates a draft with cleaned document note, strips nothing from typed save, isolates learners, and never logs or persists file data (SC-005)', async () => {
    const ownerId = randomUUID();
    const otherUserId = randomUUID();
    const secretPhrase = 'CONFIDENTIAL_ZETA_PIPELINE_7712';
    const secretFileName = 'my-secret-cv-2026.txt';
    const logsBefore = t.logLines.length;

    const okRes = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, ownerId)
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', Buffer.from(`Projects: ${secretPhrase}`, 'utf8'), secretFileName)
      .expect(200);

    const draft = DocumentTopicDraft.parse(okRes.body);
    expect(draft.document).toEqual({
      fileName: secretFileName,
      characters: `Projects: ${secretPhrase}`.length,
      truncated: false,
    });
    expect(draft.fingerprint).toBeTruthy();

    // Another learner sees nothing in mine, and saving without `document` skips model review.
    const otherMine = TopicPage.parse(
      (await http().get('/topics/mine').set(USER_ID_HEADER, otherUserId).expect(200)).body,
    );
    expect(otherMine.items).toHaveLength(0);

    const { document: _note, ...saveBody } = draft;
    expect(_note.fileName).toBe(secretFileName);
    const savedRes = await http()
      .post('/topics')
      .set(USER_ID_HEADER, ownerId)
      .send(saveBody)
      .expect(201);
    const saved = Topic.parse(savedRes.body);
    expect(saved.request).toBe('Data analyst interview');

    // Search logs, topics and topic_generations: no document text and no file name anywhere.
    const newLogs = t.logLines.slice(logsBefore).join('\n');
    const dbDump = JSON.stringify([...t.store.topics.values(), ...t.store.topicGenerations]);
    for (const haystack of [newLogs, dbDump]) {
      expect(haystack).not.toContain(secretPhrase);
      expect(haystack).not.toContain(secretFileName);
    }
    expect(t.store.topicGenerations.filter((row) => row.userId === ownerId)).toHaveLength(1);
  });

  it('keeps Vietnamese letters of the file name in the note (UTF-8 multipart names)', async () => {
    const fileName = 'CV Nguyễn Văn Á.txt';
    const res = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, randomUUID())
      .field('request', 'Data analyst interview')
      .field('level', 'B1')
      .attach('document', Buffer.from('Projects: sales dashboard', 'utf8'), fileName)
      .expect(200);
    expect(DocumentTopicDraft.parse(res.body).document.fileName).toBe(fileName);
  });

  it('returns truncated note, cleans long/control filenames, reads DOCX, handles 422 DOCUMENT_PERSONAL_DATA and 429 TOPIC_LIMIT_REACHED', async () => {
    const userId = randomUUID();
    const longTxt = Buffer.from('a'.repeat(DOCUMENT_LIMITS.maxChars + 250), 'utf8');
    const overlongName = `${'outline-'.repeat(16)}.txt`;

    const truncatedRes = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Long outline talk')
      .field('level', 'B2')
      .attach('document', longTxt, overlongName)
      .expect(200);
    const parsed = DocumentTopicDraft.parse(truncatedRes.body);
    expect(parsed.document).toEqual({
      fileName: overlongName.slice(0, 120),
      characters: DOCUMENT_LIMITS.maxChars + 250,
      truncated: true,
    });

    // Direct service check verifies control characters stripped from filename before DocumentNote check.
    const cleanServiceDraft = await t.app.get(TopicsService).generateDraftFromDocument(
      randomUUID(),
      { request: 'Control char test', level: 'B1' },
      {
        buffer: Buffer.from('Project Alpha text', 'utf8'),
        originalname: 'cv\u0007\n-2026.txt',
        size: 18,
      },
    );
    expect(cleanServiceDraft.document.fileName).toBe('cv-2026.txt');

    // Attempt 2 triggers 422 DOCUMENT_PERSONAL_DATA from model and consumes the remaining quota (2/2).
    jest.spyOn(t.app.get(StructuredLlm), 'generateObject').mockResolvedValue({
      ok: true,
      draft: {
        title: 'Backend interview',
        summaryVi: 'Phỏng vấn vị trí backend developer.',
        category: 'work_study',
        level: 'B1',
        scenario: {
          partnerRole: 'a hiring lead',
          learnerRole: 'a backend candidate',
          setting: 'Contact hr@acme.io after the technical call.',
          goals: ['Present EchoLingo API', 'Discuss scaling'],
        },
        targetWords: ['api', 'cache', 'index', 'queue', 'schema', 'worker'].map((text) => ({
          text,
          forms: [],
        })),
      },
    });
    const personalRes = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Backend CV talk')
      .field('level', 'B1')
      .attach('document', readFileSync(SAMPLE_DOCX), 'sample.docx')
      .expect(422);
    expect(ErrorResponse.parse(personalRes.body).code).toBe('DOCUMENT_PERSONAL_DATA');

    // Attempt 3 hits daily limit 429 TOPIC_LIMIT_REACHED.
    const limitRes = await http()
      .post('/topics/drafts/from-document')
      .set(USER_ID_HEADER, userId)
      .field('request', 'Third try today')
      .field('level', 'B1')
      .attach('document', Buffer.from('Enough text here', 'utf8'), 'third.txt')
      .expect(429);
    expect(ErrorResponse.parse(limitRes.body).code).toBe('TOPIC_LIMIT_REACHED');
  });
});
