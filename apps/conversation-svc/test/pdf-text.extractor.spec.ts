import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOCUMENT_LIMITS } from '@echo-lingo/contracts';

import { DocumentReadError } from '../src/documents/document-text-extractor';
import { PdfTextExtractor } from '../src/documents/pdf-text.extractor';

import { buildPdfBuffer } from './helpers/document-fixtures';

const FIXTURES_DIR = join(__dirname, 'fixtures', 'documents');

describe('PdfTextExtractor', () => {
  const extractor = new PdfTextExtractor();

  it('extracts selectable text across pages from sample.pdf', async () => {
    const buffer = readFileSync(join(FIXTURES_DIR, 'sample.pdf'));
    const result = await extractor.extract(buffer);
    expect(result.pages).toBe(2);
    expect(result.text).toContain('Data Analyst Interview Page One');
    expect(result.text).toContain('SQL Pipeline Project Page Two');
  });

  it('rejects image-only.pdf with no selectable text as unreadable', async () => {
    const buffer = readFileSync(join(FIXTURES_DIR, 'image-only.pdf'));
    await expect(extractor.extract(buffer)).rejects.toMatchObject({
      name: DocumentReadError.name,
      kind: 'unreadable',
    });
  });

  it('reads at most DOCUMENT_LIMITS.maxPages pages from longer PDFs', async () => {
    const pageCount = DOCUMENT_LIMITS.maxPages + 2;
    const lines = Array.from({ length: pageCount }, (_, i) => `Page ${i + 1} marker`);
    const result = await extractor.extract(buildPdfBuffer(lines));

    expect(result.pages).toBe(pageCount);
    expect(result.text).toContain('Page 1 marker');
    expect(result.text).toContain(`Page ${DOCUMENT_LIMITS.maxPages} marker`);
    expect(result.text).not.toContain(`Page ${DOCUMENT_LIMITS.maxPages + 1} marker`);
    expect(result.text).not.toContain(`Page ${pageCount} marker`);
  });

  it('rejects encrypted or damaged PDFs as unreadable', async () => {
    const encryptedStub = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Filter /Standard /V 2 >>\nendobj\ntrailer\n<< /Encrypt 1 0 R >>\n%%EOF',
      'latin1',
    );
    const damaged = Buffer.from('%PDF-1.4\ngarbage_not_a_pdf', 'latin1');

    await expect(extractor.extract(encryptedStub)).rejects.toMatchObject({ kind: 'unreadable' });
    await expect(extractor.extract(damaged)).rejects.toMatchObject({ kind: 'unreadable' });
  });
});
