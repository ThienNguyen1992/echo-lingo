import type { DocumentType } from '@echo-lingo/contracts';

export type DocumentReadErrorKind = 'unreadable' | 'unsupported';

/** Typed error raised when an uploaded document cannot be identified or read. */
export class DocumentReadError extends Error {
  constructor(
    readonly kind: DocumentReadErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'DocumentReadError';
  }
}

/** Raw text extracted by a format-specific adapter before reader bounding. */
export interface ExtractedTextChunk {
  text: string;
  pages?: number;
}

/** Bounded extracted text returned by `DocumentTextReader` (data-model.md ExtractedText). */
export interface BoundedDocumentText {
  text: string;
  characters: number;
  truncated: boolean;
  type: DocumentType;
  pages?: number;
}

export const DOCUMENT_TEXT_EXTRACTORS = Symbol('DOCUMENT_TEXT_EXTRACTORS');

/**
 * Strategy port (https://refactoring.guru/design-patterns/strategy) for extracting plain text
 * from an in-memory document buffer without touching disk or logging its contents.
 */
export interface DocumentTextExtractor {
  readonly type: DocumentType;
  extract(buffer: Buffer): Promise<ExtractedTextChunk>;
}
