import { DOCUMENT_LIMITS } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';
import mammoth from 'mammoth';

import { DocumentReadError } from './document-text-extractor';
import type { DocumentTextExtractor, ExtractedTextChunk } from './document-text-extractor';
import { readZipDirectory } from './zip-directory';

/**
 * Adapter (https://refactoring.guru/design-patterns/adapter) over `mammoth` (`extractRawText`).
 * Verifies the ZIP directory header and uncompressed size limit (`maxExpandedBytes`) BEFORE
 * inflating any entry so oversized archives and zip bombs are rejected without decompression.
 */
@Injectable()
export class DocxTextExtractor implements DocumentTextExtractor {
  readonly type = 'docx' as const;

  async extract(buffer: Buffer): Promise<ExtractedTextChunk> {
    const directory = readZipDirectory(buffer);
    if (!directory) {
      throw new DocumentReadError('unreadable', 'DOCX archive is damaged or encrypted');
    }
    if (!directory.entries.some((entry) => entry.name === 'word/document.xml')) {
      throw new DocumentReadError('unreadable', 'DOCX archive has no document body');
    }
    if (directory.totalUncompressedBytes > DOCUMENT_LIMITS.maxExpandedBytes) {
      throw new DocumentReadError('unreadable', 'DOCX expanded size exceeds limit');
    }

    let text: string;
    try {
      const result = await mammoth.extractRawText({ buffer });
      text = result.value;
    } catch {
      throw new DocumentReadError('unreadable', 'DOCX document could not be parsed');
    }
    if (text.trim().length === 0) {
      throw new DocumentReadError('unreadable', 'DOCX document has no readable text');
    }
    return { text };
  }
}
