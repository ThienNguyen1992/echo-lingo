import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { CORRECTION_KIND_LABELS, REPORT_COPY, REVIEW_GROUP_LABELS } from './copy.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('REPORT_COPY', () => {
  it('has no imports so node --test loads it standalone', () => {
    const source = readFileSync(join(here, 'copy.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
    assert.equal(/\brequire\(/.test(source), false);
  });

  it('provides required Vietnamese strings for pending, toast, overview, and sections', () => {
    assert.equal(REPORT_COPY.pendingTitle, 'Đang tạo báo cáo…');
    assert.equal(REPORT_COPY.readyToast, 'Báo cáo đã sẵn sàng');
    assert.ok(REPORT_COPY.durationLabel.length > 0);
    assert.ok(REPORT_COPY.turnsLabel.length > 0);
    assert.ok(REPORT_COPY.wpmLabel.length > 0);
    assert.ok(REPORT_COPY.fillerLabel.length > 0);
    assert.ok(REPORT_COPY.pronunciationLabel.length > 0);
    assert.equal(CORRECTION_KIND_LABELS.grammar, 'Ngữ pháp');
    assert.equal(CORRECTION_KIND_LABELS.wording, 'Cách dùng từ');
    assert.equal(CORRECTION_KIND_LABELS.pronunciation, 'Phát âm');
  });

  it('has the Vietnamese strings of the report v2 sections', () => {
    for (const key of [
      'reviewHeading',
      'practiceMinutesLabel',
      'newWordsLabel',
      'pointsLabel',
      'tableEmpty',
      'goodPhrasesHeading',
      'listeningHeading',
      'listeningCorrect',
      'listeningWrong',
      'speakAgainHeading',
      'speakAgainNotStored',
      'goalsHeading',
      'goalReached',
      'goalNotReached',
      'unavailableTitle',
      'retryButton',
      'noReport',
      'recentOnlyNotice',
    ]) {
      assert.ok(REPORT_COPY[key].length > 0, key);
    }
    assert.ok(REPORT_COPY.recentOnlyNotice.includes('60'));
    assert.equal(REPORT_COPY.retryButton, 'Thử lại');
  });

  it('names the four groups of the table like the teacher model', () => {
    assert.deepEqual(Object.values(REVIEW_GROUP_LABELS), [
      'Phát âm',
      'Ngữ pháp',
      'Từ vựng',
      'Cách diễn đạt',
    ]);
    assert.deepEqual(Object.keys(REVIEW_GROUP_LABELS), [
      'pronunciation',
      'grammar',
      'vocabulary',
      'expression',
    ]);
  });
});
