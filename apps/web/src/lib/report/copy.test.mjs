import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { CORRECTION_KIND_LABELS, REPORT_COPY } from './copy.ts';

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
});
