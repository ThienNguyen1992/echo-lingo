import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  DOCUMENT_ACCEPT,
  DOCUMENT_MAX_BYTES,
  documentErrorText,
  documentExtensionOf,
  formatDocumentSize,
  isAllowedDocumentFileName,
  validatePickedDocument,
} from './document.ts';

// T011 (feature 013, US2): browser pre-checks and Vietnamese error texts without imports.

describe('document file checks', () => {
  it('exposes the 2 MB limit and allowed extensions', () => {
    assert.equal(DOCUMENT_MAX_BYTES, 2_097_152);
    assert.equal(DOCUMENT_ACCEPT, '.pdf,.docx,.txt');
    assert.equal(documentExtensionOf('resume.PDF'), 'pdf');
    assert.equal(documentExtensionOf('noext'), '');
    assert.equal(isAllowedDocumentFileName('cv.pdf'), true);
    assert.equal(isAllowedDocumentFileName('outline.DOCX'), true);
    assert.equal(isAllowedDocumentFileName('notes.txt'), true);
    assert.equal(isAllowedDocumentFileName('fake.exe'), false);
    assert.equal(isAllowedDocumentFileName('scan.png'), false);
  });

  it('formats sizes clearly', () => {
    assert.equal(formatDocumentSize(512), '512 B');
    assert.equal(formatDocumentSize(18_432), '18 KB');
    assert.equal(formatDocumentSize(1_572_864), '1.5 MB');
  });

  it('refuses wrong extension and oversize files in Vietnamese before upload', () => {
    const wrongExt = validatePickedDocument({ name: 'script.exe', size: 1024 });
    assert.match(wrongExt ?? '', /PDF, DOCX hoặc TXT/);

    const oversize = validatePickedDocument({ name: 'big.pdf', size: DOCUMENT_MAX_BYTES + 1 });
    assert.match(oversize ?? '', /2 MB/);

    assert.equal(validatePickedDocument({ name: 'ok.docx', size: DOCUMENT_MAX_BYTES }), null);
  });
});

describe('documentErrorText', () => {
  const codes = [
    'DOCUMENT_TOO_LARGE',
    'DOCUMENT_UNSUPPORTED',
    'DOCUMENT_UNREADABLE',
    'DOCUMENT_PERSONAL_DATA',
    'DOCUMENT_MISSING',
  ];

  it('returns distinct Vietnamese copy for all five DOCUMENT_* error codes', () => {
    const texts = codes.map((code) => documentErrorText(code));
    for (const msg of texts) {
      assert.ok(msg && msg.length > 20);
      assert.doesNotMatch(msg, /DOCUMENT_/);
    }
    assert.equal(new Set(texts).size, codes.length);
    assert.match(documentErrorText('DOCUMENT_TOO_LARGE') ?? '', /2 MB/);
    assert.match(documentErrorText('DOCUMENT_UNREADABLE') ?? '', /PDF có chữ chọn được|TXT/);
    assert.match(documentErrorText('DOCUMENT_PERSONAL_DATA') ?? '', /email hoặc số điện thoại/);
  });

  it('returns null for non-document error codes', () => {
    assert.equal(documentErrorText('LLM_UNAVAILABLE'), null);
  });
});
