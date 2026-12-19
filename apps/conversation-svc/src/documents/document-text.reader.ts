import { DOCUMENT_LIMITS } from '@echo-lingo/contracts';
import type { DocumentType } from '@echo-lingo/contracts';
import { Inject, Injectable, Logger, Optional } from '@nestjs/common';
import type { LoggerService } from '@nestjs/common';

import { DOCUMENT_TEXT_EXTRACTORS, DocumentReadError } from './document-text-extractor';
import type {
  BoundedDocumentText,
  DocumentTextExtractor,
  ExtractedTextChunk,
} from './document-text-extractor';
import { isZipHeader, readZipDirectory } from './zip-directory';

export const DOCUMENT_EXTRACT_TIMEOUT_MS = Symbol('DOCUMENT_EXTRACT_TIMEOUT_MS');
export const DOCUMENT_READER_LOGGER = Symbol('DOCUMENT_READER_LOGGER');

const PDF_MAGIC = Buffer.from('%PDF-', 'ascii');

function isValidUtf8Text(buffer: Buffer): boolean {
  if (buffer.includes(0)) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    return true;
  } catch {
    return false;
  }
}

/**
 * Sniffs the true format solely from raw bytes (FR-002), never trusting file name or MIME headers:
 * `%PDF-` is PDF; a ZIP archive whose Central Directory contains `word/document.xml` is DOCX;
 * valid NUL-free UTF-8 text is TXT; everything else is rejected as `unsupported`.
 */
export function sniffDocumentType(buffer: Buffer): DocumentType {
  if (buffer.length >= PDF_MAGIC.length && buffer.subarray(0, PDF_MAGIC.length).equals(PDF_MAGIC)) {
    return 'pdf';
  }
  if (isZipHeader(buffer)) {
    const dir = readZipDirectory(buffer);
    if (dir?.entries.some((entry) => entry.name === 'word/document.xml')) {
      return 'docx';
    }
    throw new DocumentReadError('unsupported', 'Document format is not supported');
  }
  if (isValidUtf8Text(buffer)) {
    return 'txt';
  }
  throw new DocumentReadError('unsupported', 'Document format is not supported');
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new DocumentReadError('unreadable', 'Document reading timed out'));
    }, timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err: unknown) => {
        clearTimeout(timer);
        reject(err instanceof Error ? err : new Error('Document extraction failed'));
      },
    );
  });
}

function boundExtractedText(chunk: ExtractedTextChunk, type: DocumentType): BoundedDocumentText {
  const collapsed = chunk.text.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0) {
    throw new DocumentReadError('unreadable', 'Document contains no readable text');
  }
  const characters = collapsed.length;
  const truncated = characters > DOCUMENT_LIMITS.maxChars;
  const text = truncated ? collapsed.slice(0, DOCUMENT_LIMITS.maxChars) : collapsed;
  return chunk.pages === undefined
    ? { text, characters, truncated, type }
    : { text, characters, truncated, type, pages: chunk.pages };
}

/**
 * Coordinates content sniffing, Strategy selection (https://refactoring.guru/design-patterns/strategy)
 * across format Adapter implementations (https://refactoring.guru/design-patterns/adapter),
 * timeout enforcement, whitespace collapsing, and 6,000-character bounding.
 * Logs only coarse metadata (`outcome`, `type`, `characters`, `truncated`), never text or file names.
 */
@Injectable()
export class DocumentTextReader {
  private readonly extractors: ReadonlyMap<DocumentType, DocumentTextExtractor>;

  constructor(
    @Inject(DOCUMENT_TEXT_EXTRACTORS) extractors: readonly DocumentTextExtractor[],
    @Optional()
    @Inject(DOCUMENT_EXTRACT_TIMEOUT_MS)
    private readonly timeoutMs: number = DOCUMENT_LIMITS.extractTimeoutMs,
    @Optional()
    @Inject(DOCUMENT_READER_LOGGER)
    private readonly logger: LoggerService = new Logger(DocumentTextReader.name),
  ) {
    this.extractors = new Map(extractors.map((extractor) => [extractor.type, extractor]));
  }

  async read(buffer: Buffer): Promise<BoundedDocumentText> {
    let type: DocumentType | undefined;
    try {
      type = sniffDocumentType(buffer);
      const extractor = this.extractors.get(type);
      if (!extractor) {
        throw new DocumentReadError('unsupported', 'Document extractor is not registered');
      }
      const chunk = await withTimeout(extractor.extract(buffer), this.timeoutMs);
      const bounded = boundExtractedText(chunk, type);
      this.logger.log(
        JSON.stringify({
          event: 'document.read',
          outcome: 'ok',
          type: bounded.type,
          characters: bounded.characters,
          truncated: bounded.truncated,
        }),
      );
      return bounded;
    } catch (error) {
      const readError =
        error instanceof DocumentReadError
          ? error
          : new DocumentReadError('unreadable', 'Document could not be read');
      this.logger.warn(
        JSON.stringify({
          event: 'document.read',
          outcome: readError.kind,
          type: type ?? 'unknown',
        }),
      );
      throw readError;
    }
  }
}
