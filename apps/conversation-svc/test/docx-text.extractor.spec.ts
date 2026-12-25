import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DOCUMENT_LIMITS } from '@echo-lingo/contracts';

import { DocumentReadError } from '../src/documents/document-text-extractor';
import { DocxTextExtractor } from '../src/documents/docx-text.extractor';

import { buildZipBuffer, minimalDocxXml } from './helpers/document-fixtures';

const SAMPLE_DOCX = join(__dirname, 'fixtures', 'documents', 'sample.docx');

describe('DocxTextExtractor', () => {
  const extractor = new DocxTextExtractor();

  it('extracts paragraphs and table text from sample.docx', async () => {
    const buffer = readFileSync(SAMPLE_DOCX);
    const result = await extractor.extract(buffer);
    expect(result.text).toContain('Software Engineer Resume Summary');
    expect(result.text).toContain('EchoLingo API');
    expect(result.text).toContain('Backend TypeScript');
  });

  it('rejects a zip-bomb-like DOCX above maxExpandedBytes before inflating', async () => {
    const bomb = buildZipBuffer([
      {
        name: 'word/document.xml',
        data: minimalDocxXml('<w:p><w:r><w:t>Small compressed XML</w:t></w:r></w:p>'),
        fakeUncompressedSize: DOCUMENT_LIMITS.maxExpandedBytes + 1024,
      },
    ]);

    await expect(extractor.extract(bomb)).rejects.toMatchObject({
      name: DocumentReadError.name,
      kind: 'unreadable',
    });
  });

  it('rejects an encrypted (OLE2) or damaged DOCX as unreadable', async () => {
    const oleEncrypted = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0, 0, 0]);
    const truncated = readFileSync(SAMPLE_DOCX).subarray(0, 100);

    await expect(extractor.extract(oleEncrypted)).rejects.toMatchObject({ kind: 'unreadable' });
    await expect(extractor.extract(truncated)).rejects.toMatchObject({ kind: 'unreadable' });
  });

  it('rejects a DOCX containing no text or missing word/document.xml as unreadable', async () => {
    const emptyTextDocx = buildZipBuffer([
      { name: 'word/document.xml', data: minimalDocxXml('<w:p><w:r><w:t>   </w:t></w:r></w:p>') },
    ]);
    const wrongZip = buildZipBuffer([{ name: 'notes.txt', data: Buffer.from('hello', 'utf8') }]);

    await expect(extractor.extract(emptyTextDocx)).rejects.toMatchObject({ kind: 'unreadable' });
    await expect(extractor.extract(wrongZip)).rejects.toMatchObject({ kind: 'unreadable' });
  });
});
