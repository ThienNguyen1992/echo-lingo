import { z } from 'zod';

import { TopicDraft, TopicLevel, TopicRequestText } from './topics.js';

/**
 * Custom topic document contracts (feature 013, specs/013-custom-topic-documents/data-model.md
 * and contracts/rest-and-errors.md). Shared by conversation-svc, the gateway and the web client.
 */

/** Bounds on an uploaded document and its in-memory text extraction (FR-002, FR-004, FR-011). */
export const DOCUMENT_LIMITS = {
  maxBytes: 2_097_152,
  maxChars: 6000,
  maxPages: 10,
  extractTimeoutMs: 10_000,
  maxExpandedBytes: 20_971_520,
} as const;

export const DOCUMENT_FILE_NAME_MAX = 120;

/** Content-sniffed document formats supported by conversation-svc (FR-002). */
export const DOCUMENT_TYPES = ['pdf', 'docx', 'txt'] as const;
export const DocumentType = z.enum(DOCUMENT_TYPES);
export type DocumentType = z.infer<typeof DocumentType>;

/** Machine-readable error codes returned for attached-document topic generation. */
export const DOCUMENT_ERROR_CODES = {
  DOCUMENT_TOO_LARGE: 'DOCUMENT_TOO_LARGE',
  DOCUMENT_UNSUPPORTED: 'DOCUMENT_UNSUPPORTED',
  DOCUMENT_UNREADABLE: 'DOCUMENT_UNREADABLE',
  DOCUMENT_PERSONAL_DATA: 'DOCUMENT_PERSONAL_DATA',
  DOCUMENT_MISSING: 'DOCUMENT_MISSING',
} as const;
export type DocumentErrorCode = (typeof DOCUMENT_ERROR_CODES)[keyof typeof DOCUMENT_ERROR_CODES];

// eslint-disable-next-line no-control-regex
const NoControlChars = /^[^\u0000-\u001f\u007f]*$/;

/** Display-only metadata about the attached document returned beside a draft; never stored. */
export const DocumentNote = z.object({
  fileName: z.string().trim().min(1).max(DOCUMENT_FILE_NAME_MAX).regex(NoControlChars),
  characters: z.int().min(1),
  truncated: z.boolean(),
});
export type DocumentNote = z.infer<typeof DocumentNote>;

/** Draft returned by `POST /api/topics/drafts/from-document`. */
export const DocumentTopicDraft = TopicDraft.extend({
  document: DocumentNote,
});
export type DocumentTopicDraft = z.infer<typeof DocumentTopicDraft>;

/** Text fields of the multipart `POST /api/topics/drafts/from-document` form (FR-003). */
export const CreateTopicDraftFromDocumentFields = z.strictObject({
  request: TopicRequestText,
  level: TopicLevel,
});
export type CreateTopicDraftFromDocumentFields = z.infer<typeof CreateTopicDraftFromDocumentFields>;
