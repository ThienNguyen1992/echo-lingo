import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOCUMENT_LIMITS } from '@echo-lingo/contracts';
import type { LoggerService } from '@nestjs/common';
import { Test } from '@nestjs/testing';

import {
  DOCUMENT_TEXT_EXTRACTORS,
  DocumentReadError,
} from '../src/documents/document-text-extractor';
import type { DocumentTextExtractor } from '../src/documents/document-text-extractor';
import { DocumentTextReader } from '../src/documents/document-text.reader';
import { DocumentsModule } from '../src/documents/documents.module';
import { DocxTextExtractor } from '../src/documents/docx-text.extractor';
import { PdfTextExtractor } from '../src/documents/pdf-text.extractor';
import { TxtTextExtractor } from '../src/documents/txt-text.extractor';

import { buildZipBuffer } from './helpers/document-fixtures';

const FIXTURES_DIR = join(__dirname, 'fixtures', 'documents');

function createSpyLogger(): { logger: LoggerService; entries: string[] } {
  const entries: string[] = [];
  const push = (msg: unknown) => {
    entries.push(typeof msg === 'string' ? msg : JSON.stringify(msg));
  };
  return {
    entries,
    logger: { log: push, error: push, warn: push, debug: push, verbose: push },
  };
}

describe('TxtTextExtractor', () => {
  const extractor = new TxtTextExtractor();

  it('decodes UTF-8 text and removes a leading UTF-8 BOM', async () => {
    const bomTxt = Buffer.concat([
      Buffer.from([0xef, 0xbb, 0xbf]),
      Buffer.from('Hello Việt Nam', 'utf8'),
    ]);
    await expect(extractor.extract(bomTxt)).resolves.toEqual({ text: 'Hello Việt Nam' });
  });

  it('rejects invalid UTF-8, empty text, and null-byte buffers as unreadable', async () => {
    await expect(extractor.extract(Buffer.from([0xff, 0xfe, 0x80]))).rejects.toMatchObject({
      kind: 'unreadable',
    });
    await expect(extractor.extract(Buffer.from('   \n\t  ', 'utf8'))).rejects.toMatchObject({
      kind: 'unreadable',
    });
    await expect(extractor.extract(Buffer.from('abc\u0000def', 'utf8'))).rejects.toMatchObject({
      kind: 'unreadable',
    });
  });
});

describe('DocumentTextReader', () => {
  const defaultExtractors: DocumentTextExtractor[] = [
    new TxtTextExtractor(),
    new DocxTextExtractor(),
    new PdfTextExtractor(),
  ];

  it('wires DocumentsModule in Nest DI and detects real PDF and DOCX fixtures from bytes', async () => {
    const moduleRef = await Test.createTestingModule({ imports: [DocumentsModule] }).compile();
    const reader = moduleRef.get(DocumentTextReader);

    const pdfOut = await reader.read(readFileSync(join(FIXTURES_DIR, 'sample.pdf')));
    expect(pdfOut.type).toBe('pdf');
    expect(pdfOut.pages).toBe(2);
    expect(pdfOut.text).toContain('Data Analyst Interview Page One');

    const docxOut = await reader.read(readFileSync(join(FIXTURES_DIR, 'sample.docx')));
    expect(docxOut.type).toBe('docx');
    expect(docxOut.text).toContain('EchoLingo API');

    await moduleRef.close();
  });

  it('treats valid UTF-8 text as TXT regardless of file name (e.g. TXT uploaded as .docx)', async () => {
    const { logger } = createSpyLogger();
    const reader = new DocumentTextReader(
      defaultExtractors,
      DOCUMENT_LIMITS.extractTimeoutMs,
      logger,
    );

    const result = await reader.read(Buffer.from('Interview prep notes\nReact and SQL', 'utf8'));
    expect(result).toEqual({
      type: 'txt',
      text: 'Interview prep notes React and SQL',
      characters: 'Interview prep notes React and SQL'.length,
      truncated: false,
    });
  });

  it('rejects binary executables (.exe disguised as .pdf) and plain ZIPs as unsupported', async () => {
    const { logger } = createSpyLogger();
    const reader = new DocumentTextReader(
      defaultExtractors,
      DOCUMENT_LIMITS.extractTimeoutMs,
      logger,
    );

    const fakeExe = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0xff, 0xfe]);
    const plainZip = buildZipBuffer([
      { name: 'readme.txt', data: Buffer.from('not a docx', 'utf8') },
    ]);

    await expect(reader.read(fakeExe)).rejects.toMatchObject({
      name: DocumentReadError.name,
      kind: 'unsupported',
    });
    await expect(reader.read(plainZip)).rejects.toMatchObject({
      name: DocumentReadError.name,
      kind: 'unsupported',
    });
  });

  it('rejects empty buffers and collapses whitespace before cutting at 6000 characters', async () => {
    const { logger } = createSpyLogger();
    const reader = new DocumentTextReader(
      defaultExtractors,
      DOCUMENT_LIMITS.extractTimeoutMs,
      logger,
    );

    await expect(reader.read(Buffer.alloc(0))).rejects.toMatchObject({ kind: 'unreadable' });

    const longRaw = `  ${'word '.repeat(1300)}  `; // 6,500 chars after collapse - 1
    const result = await reader.read(Buffer.from(longRaw, 'utf8'));
    expect(result.truncated).toBe(true);
    expect(result.characters).toBe(longRaw.trim().length);
    expect(result.text).toHaveLength(DOCUMENT_LIMITS.maxChars);
  });

  it('enforces extractTimeoutMs using a fake slow extractor', async () => {
    const { logger } = createSpyLogger();
    const slowPdf: DocumentTextExtractor = {
      type: 'pdf',
      extract: () =>
        new Promise((resolve) => {
          setTimeout(() => resolve({ text: 'late text' }), 200).unref();
        }),
    };
    const moduleRef = await Test.createTestingModule({
      providers: [DocumentTextReader, { provide: DOCUMENT_TEXT_EXTRACTORS, useValue: [slowPdf] }],
    }).compile();
    expect(moduleRef.get(DocumentTextReader)).toBeInstanceOf(DocumentTextReader);
    await moduleRef.close();

    const fastTimeoutReader = new DocumentTextReader([slowPdf], 15, logger);
    await expect(fastTimeoutReader.read(Buffer.from('%PDF-1.4\n', 'latin1'))).rejects.toMatchObject(
      {
        kind: 'unreadable',
      },
    );
  });

  it('never writes document content, secrets, or file names to any log line', async () => {
    const { logger, entries } = createSpyLogger();
    const reader = new DocumentTextReader(
      defaultExtractors,
      DOCUMENT_LIMITS.extractTimeoutMs,
      logger,
    );
    const secretPhrase = 'CONFIDENTIAL_SALARY_MARKER_9912';

    await reader.read(Buffer.from(`Private notes: ${secretPhrase}`, 'utf8'));
    await expect(reader.read(Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0xff]))).rejects.toThrow();

    expect(entries.length).toBe(2);
    for (const line of entries) {
      expect(line).not.toContain(secretPhrase);
      expect(line).not.toContain('Private notes');
      expect(line).not.toContain('.pdf');
      expect(line).not.toContain('.docx');
    }
    expect(JSON.parse(entries[0] ?? '{}')).toEqual({
      event: 'document.read',
      outcome: 'ok',
      type: 'txt',
      characters: `Private notes: ${secretPhrase}`.length,
      truncated: false,
    });
    expect(JSON.parse(entries[1] ?? '{}')).toEqual({
      event: 'document.read',
      outcome: 'unsupported',
      type: 'unknown',
    });
  });
});
