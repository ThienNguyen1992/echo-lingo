import { Injectable } from '@nestjs/common';

import { DocumentReadError } from './document-text-extractor';
import type { DocumentTextExtractor, ExtractedTextChunk } from './document-text-extractor';

/**
 * Adapter (https://refactoring.guru/design-patterns/adapter) over Web/Node `TextDecoder`
 * for strict UTF-8 plain text files (BOM stripped; empty or invalid UTF-8 is `unreadable`).
 */
@Injectable()
export class TxtTextExtractor implements DocumentTextExtractor {
  readonly type = 'txt' as const;

  extract(buffer: Buffer): Promise<ExtractedTextChunk> {
    if (buffer.includes(0)) {
      return Promise.reject(new DocumentReadError('unreadable', 'Text file contains null bytes'));
    }
    let decoded: string;
    try {
      decoded = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      return Promise.reject(new DocumentReadError('unreadable', 'Text file is not valid UTF-8'));
    }
    const text = decoded.replace(/^\uFEFF/, '');
    if (text.trim().length === 0) {
      return Promise.reject(new DocumentReadError('unreadable', 'Text file is empty'));
    }
    return Promise.resolve({ text });
  }
}
