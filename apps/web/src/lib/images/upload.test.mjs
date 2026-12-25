import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  UPLOAD_ACCEPT,
  UPLOAD_COPY,
  UPLOAD_MAX_BYTES,
  markNoticed,
  needsNotice,
  refusalFor,
} from './upload.ts';

const MB = 1024 * 1024;

test('jpg, png and webp up to 5 MB may be sent', () => {
  for (const type of ['image/jpeg', 'image/png', 'image/webp']) {
    assert.equal(refusalFor({ type, size: 300 * 1024 }), null);
    assert.equal(refusalFor({ type, size: UPLOAD_MAX_BYTES }), null);
  }
  assert.equal(UPLOAD_ACCEPT, 'image/jpeg,image/png,image/webp');
});

test('a file over 5 MB is refused in Vietnamese', () => {
  assert.equal(refusalFor({ type: 'image/jpeg', size: 9 * MB }), UPLOAD_COPY.tooLarge);
  assert.equal(refusalFor({ type: 'image/png', size: UPLOAD_MAX_BYTES + 1 }), UPLOAD_COPY.tooLarge);
});

test('other types are refused, whatever their size', () => {
  for (const type of ['application/pdf', 'image/gif', 'text/plain', '']) {
    assert.equal(refusalFor({ type, size: 1000 }), UPLOAD_COPY.unsupported);
  }
  assert.equal(refusalFor({ type: 'application/pdf', size: 9 * MB }), UPLOAD_COPY.unsupported);
});

test('an empty file is refused', () => {
  assert.equal(refusalFor({ type: 'image/jpeg', size: 0 }), UPLOAD_COPY.empty);
});

test('the notice is shown before the first photo of a conversation, then not again', () => {
  assert.equal(needsNotice('a'), true);
  markNoticed('a');
  assert.equal(needsNotice('a'), false);
  assert.equal(needsNotice('b'), true);
});

test('the words carry no technical terms', () => {
  for (const text of Object.values(UPLOAD_COPY)) {
    assert.doesNotMatch(text, /\b(upload|server|bytes?|EXIF|MIME|API|socket)\b/i);
  }
});
