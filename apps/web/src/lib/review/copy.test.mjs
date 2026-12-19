import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  REVIEW_CARD_GROUP_LABELS,
  REVIEW_CARD_KIND_LABELS,
  REVIEW_COPY,
  REVIEW_RATING_OPTIONS,
} from './copy.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('REVIEW_COPY (T015)', () => {
  it('has no imports so node --test loads it standalone', () => {
    const source = readFileSync(join(here, 'copy.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
    assert.equal(/\brequire\(/.test(source), false);
  });

  it('defines four rating options 1..4 in Vietnamese', () => {
    assert.deepEqual(
      REVIEW_RATING_OPTIONS.map((o) => o.rating),
      [1, 2, 3, 4],
    );
    for (const option of REVIEW_RATING_OPTIONS) {
      assert.ok(option.label.length > 0);
      assert.ok(option.hint.length > 0);
    }
  });

  it('defines Vietnamese copy for home, round, pronunciation, removal, errors, and entry points', () => {
    assert.equal(REVIEW_COPY.navLabel, 'Ôn tập');
    assert.equal(REVIEW_COPY.startButton, 'Bắt đầu ôn');
    assert.equal(REVIEW_COPY.practisePronunciation, 'Luyện phát âm câu này');
    assert.equal(REVIEW_COPY.removeButton, 'Bỏ thẻ này');
    assert.equal(REVIEW_COPY.reportLinkText, 'Đi ôn tập');
    assert.deepEqual(Object.keys(REVIEW_CARD_GROUP_LABELS), [
      'pronunciation',
      'grammar',
      'vocabulary',
      'expression',
    ]);
    assert.deepEqual(Object.keys(REVIEW_CARD_KIND_LABELS), ['mistake', 'word', 'phrase']);
  });
});
