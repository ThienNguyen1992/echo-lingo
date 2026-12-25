import { createRequire } from 'node:module';

import { DOCUMENT_LIMITS } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';
import type * as PdfJsNamespace from 'pdfjs-dist/legacy/build/pdf.mjs';

import { DocumentReadError } from './document-text-extractor';
import type { DocumentTextExtractor, ExtractedTextChunk } from './document-text-extractor';

/**
 * Library selection & audit record (T002, research R3):
 * - PDF library: `pdfjs-dist@6.5.438` (`pdfjs-dist/legacy/build/pdf.mjs`, pinned `--save-exact`).
 *   License: `Apache-2.0`. Node 24 support: `engines.node = ">=22.13.0 || >=24"` (verified on
 *   Node v24.15.0). `npm audit`: 0 vulnerabilities in `pdfjs-dist@6.5.438` and its transitive
 *   packages. Chosen over `pdf-parse` (unmaintained) and `unpdf` (adds wildcard `pdfjs-dist: *`
 *   wrapper) because the legacy Node build extracts page text directly without canvas (`useWasm:
 *   false`, `disableFontFace: true`, `useSystemFonts: false`, `useWorkerFetch: false`,
 *   `isOffscreenCanvasSupported: false`) and reads at most `DOCUMENT_LIMITS.maxPages` pages.
 * - DOCX library: `mammoth@1.13.1` (pinned `--save-exact`), license `BSD-2-Clause`,
 *   `engines.node >= 12.0.0`, `npm audit`: 0 vulnerabilities.
 */

type PdfJsModule = typeof PdfJsNamespace;

const nodeRequire = createRequire(__filename);
let cachedPdfJs: PdfJsModule | undefined;

function loadPdfJs(): PdfJsModule {
  cachedPdfJs ??= nodeRequire('pdfjs-dist/legacy/build/pdf.mjs') as PdfJsModule;
  return cachedPdfJs;
}

function collectTextItems(items: Array<{ str?: string }>): string {
  const parts: string[] = [];
  for (const item of items) {
    if (typeof item.str === 'string' && item.str.length > 0) {
      parts.push(item.str);
    }
  }
  return parts.join(' ');
}

/**
 * Adapter (https://refactoring.guru/design-patterns/adapter) over `pdfjs-dist` legacy build.
 * Extracts text up to `DOCUMENT_LIMITS.maxPages` pages with no canvas rendering, no network
 * fetching, and no script execution. Encrypted, damaged, or image-only PDFs throw `unreadable`.
 */
@Injectable()
export class PdfTextExtractor implements DocumentTextExtractor {
  readonly type = 'pdf' as const;

  async extract(buffer: Buffer): Promise<ExtractedTextChunk> {
    if (buffer.length === 0) {
      throw new DocumentReadError('unreadable', 'PDF file is empty');
    }
    const pdfjs = loadPdfJs();
    const loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: false,
      useWorkerFetch: false,
      useWasm: false,
      disableAutoFetch: true,
      disableRange: true,
      disableStream: true,
      isOffscreenCanvasSupported: false,
      isImageDecoderSupported: false,
      stopAtErrors: true,
    });

    try {
      const pdf = await loadingTask.promise;
      const pageCount = Math.min(pdf.numPages, DOCUMENT_LIMITS.maxPages);
      const chunks: string[] = [];
      for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
        const page = await pdf.getPage(pageNumber);
        try {
          const content = await page.getTextContent();
          const pageText = collectTextItems(content.items as Array<{ str?: string }>);
          if (pageText.trim().length > 0) chunks.push(pageText);
        } finally {
          page.cleanup();
        }
      }
      const text = chunks.join(' ');
      if (text.trim().length === 0) {
        throw new DocumentReadError('unreadable', 'PDF has no selectable text');
      }
      return { text, pages: pdf.numPages };
    } catch (error) {
      if (error instanceof DocumentReadError) throw error;
      throw new DocumentReadError('unreadable', 'PDF could not be parsed');
    } finally {
      await loadingTask.destroy();
    }
  }
}
