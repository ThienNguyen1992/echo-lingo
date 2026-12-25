import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { limitReachedText, refusalText } from '../topics/refusal-text.ts';
import { topicErrorText } from '../topics/topic-copy.ts';

import {
  WEAKNESS_COPY,
  cardSummary,
  neededText,
  practiceCountText,
  sessionCountText,
} from './copy.ts';
import { practiceErrorText } from './practice-error.ts';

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

describe('practice texts', () => {
  it('shows zero mistakes as zero (FR-022)', () => {
    assert.equal(practiceCountText(0), '0 lỗi trong buổi này');
  });

  it('keeps the wording of the topic screens for the generator (FR-020)', () => {
    assert.equal(
      practiceErrorText('TOPIC_LIMIT_REACHED', { retryAfterSec: 7200 }),
      limitReachedText(7200),
    );
    assert.equal(
      practiceErrorText('TOPIC_REJECTED', { reason: 'violence' }),
      refusalText('violence'),
    );
    const unavailable = topicErrorText('LLM_UNAVAILABLE');
    assert.equal(practiceErrorText('LLM_UNAVAILABLE'), unavailable);
    assert.equal(practiceErrorText('LLM_TIMEOUT'), unavailable);
  });

  it('says so when there is no weakness left, and never shows a raw code', () => {
    assert.equal(practiceErrorText('NO_WEAKNESS'), WEAKNESS_COPY.noWeaknessNow);
    assert.doesNotMatch(practiceErrorText('SOMETHING_NEW'), /SOMETHING_NEW/);
  });
});
