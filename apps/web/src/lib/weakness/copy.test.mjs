import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { WEAKNESS_COPY, cardSummary, neededText, sessionCountText } from './copy.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('WEAKNESS_COPY', () => {
  it('stays free of imports for node --test', () => {
    const source = readFileSync(join(here, 'copy.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
  });

  it('has a non-empty Vietnamese text for every key', () => {
    for (const [key, value] of Object.entries(WEAKNESS_COPY)) {
      assert.ok(value.length > 0, key);
    }
  });
});

describe('weakness texts', () => {
  it('says "4 trong 5 buổi" (SC-001)', () => {
    assert.equal(sessionCountText(4, 5), '4 trong 5 buổi');
  });

  it('says how many more sessions are needed (FR-009)', () => {
    assert.equal(neededText(1), 'Cần thêm 1 buổi có báo cáo nữa.');
  });

  it('summarises the count for the dashboard card', () => {
    assert.match(cardSummary(0), /Chưa có/);
    assert.match(cardSummary(3), /^3 điểm yếu/);
  });
});
