import { describe, expect, it } from 'vitest';

import {
  CONVERSATION_ERROR_CODES,
  ConversationErrorCode,
  CreateTopicDraftFromDocumentFields,
  CreateTopicRequest,
  DOCUMENT_ERROR_CODES,
  DOCUMENT_FILE_NAME_MAX,
  DOCUMENT_LIMITS,
  DOCUMENT_TYPES,
  DocumentNote,
  DocumentTopicDraft,
  DocumentType,
} from '../src/index.js';

// T001 (feature 013): shared shapes for topics generated from an attached document.

const SCENARIO = {
  partnerRole: 'a technical interviewer at a SaaS company',
  learnerRole: 'a backend engineer interviewing for a senior role',
  setting: 'A 30-minute video call covering API design and past projects.',
  goals: ['Explain a high-traffic API you designed', 'Discuss trade-offs you made'],
};

const WORDS = ['latency', 'throughput', 'cache', 'index', 'migration', 'rollback'].map((text) => ({
  text,
  forms: [],
}));

const BASE_DRAFT = {
  title: 'Backend engineering interview',
  summaryVi: 'Phỏng vấn vị trí kỹ sư backend dựa trên kinh nghiệm thực tế.',
  category: 'work_study',
  level: 'B2',
  scenario: SCENARIO,
  targetWords: WORDS,
} as const;

describe('DOCUMENT_LIMITS and DOCUMENT_ERROR_CODES (data-model.md)', () => {
  it('defines the exact documented extraction and upload bounds', () => {
    expect(DOCUMENT_LIMITS).toEqual({
      maxBytes: 2_097_152,
      maxChars: 6000,
      maxPages: 10,
      extractTimeoutMs: 10_000,
      maxExpandedBytes: 20_971_520,
    });
  });

  it('registers all five document error codes on CONVERSATION_ERROR_CODES', () => {
    const expected = [
      'DOCUMENT_MISSING',
      'DOCUMENT_PERSONAL_DATA',
      'DOCUMENT_TOO_LARGE',
      'DOCUMENT_UNREADABLE',
      'DOCUMENT_UNSUPPORTED',
    ];
    expect(Object.values(DOCUMENT_ERROR_CODES).sort()).toEqual(expected);
    for (const code of expected) {
      expect(CONVERSATION_ERROR_CODES[code as keyof typeof DOCUMENT_ERROR_CODES]).toBe(code);
      expect(ConversationErrorCode.parse(code)).toBe(code);
    }
  });

  it('enumerates pdf, docx and txt types', () => {
    expect(DOCUMENT_TYPES).toEqual(['pdf', 'docx', 'txt']);
    for (const t of DOCUMENT_TYPES) {
      expect(DocumentType.parse(t)).toBe(t);
    }
    expect(DocumentType.safeParse('rtf').success).toBe(false);
  });
});

describe('DocumentNote', () => {
  it('accepts a clean note and trims fileName', () => {
    expect(
      DocumentNote.parse({ fileName: '  cv-2026.pdf  ', characters: 842, truncated: false }),
    ).toEqual({
      fileName: 'cv-2026.pdf',
      characters: 842,
      truncated: false,
    });
  });

  it('refuses empty, overlong, or control-character file names', () => {
    expect(
      DocumentNote.safeParse({ fileName: '   ', characters: 10, truncated: false }).success,
    ).toBe(false);
    expect(
      DocumentNote.safeParse({
        fileName: 'a'.repeat(DOCUMENT_FILE_NAME_MAX + 1),
        characters: 10,
        truncated: false,
      }).success,
    ).toBe(false);
    expect(
      DocumentNote.safeParse({ fileName: 'cv\n.pdf', characters: 10, truncated: false }).success,
    ).toBe(false);
    expect(
      DocumentNote.safeParse({ fileName: 'cv\u0000.pdf', characters: 10, truncated: false })
        .success,
    ).toBe(false);
  });

  it('requires at least one character and a boolean truncated flag', () => {
    expect(
      DocumentNote.safeParse({ fileName: 'cv.pdf', characters: 0, truncated: false }).success,
    ).toBe(false);
    expect(
      DocumentNote.safeParse({ fileName: 'cv.pdf', characters: 120, truncated: 'no' }).success,
    ).toBe(false);
  });
});

describe('DocumentTopicDraft and CreateTopicDraftFromDocumentFields', () => {
  it('accepts a generated draft with its document note, and rejects saving with the note still attached', () => {
    const withNote = {
      ...BASE_DRAFT,
      document: { fileName: 'cv.pdf', characters: 1450, truncated: false },
    };
    const parsed = DocumentTopicDraft.parse(withNote);
    expect(parsed.document.fileName).toBe('cv.pdf');

    // CreateTopicRequest (used when saving) is strict and must reject the display-only `document` key.
    expect(CreateTopicRequest.safeParse(parsed).success).toBe(false);

    const { document: dropped, ...saveable } = parsed;
    expect(dropped.truncated).toBe(false);
    expect(CreateTopicRequest.parse(saveable).title).toBe(BASE_DRAFT.title);
  });

  it('validates CreateTopicDraftFromDocumentFields with topic request and level bounds', () => {
    expect(
      CreateTopicDraftFromDocumentFields.parse({
        request: '  I have a Data Analyst interview next week  ',
        level: 'B1',
      }),
    ).toEqual({
      request: 'I have a Data Analyst interview next week',
      level: 'B1',
    });

    expect(
      CreateTopicDraftFromDocumentFields.safeParse({ request: 'hi', level: 'B1' }).success,
    ).toBe(false);
    expect(
      CreateTopicDraftFromDocumentFields.safeParse({ request: 'a'.repeat(201), level: 'B1' })
        .success,
    ).toBe(false);
    expect(
      CreateTopicDraftFromDocumentFields.safeParse({ request: 'Interview practice', level: 'C2' })
        .success,
    ).toBe(false);
    expect(
      CreateTopicDraftFromDocumentFields.safeParse({
        request: 'Interview practice',
        level: 'B1',
        extra: 'no',
      }).success,
    ).toBe(false);
  });
});
