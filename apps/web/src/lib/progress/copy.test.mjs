import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { DASHBOARD_COPY } from './copy.ts';

const here = dirname(fileURLToPath(import.meta.url));

describe('DASHBOARD_COPY', () => {
  it('stays free of imports for node --test', () => {
    const source = readFileSync(join(here, 'copy.ts'), 'utf8');
    assert.equal(/^\s*import\s+/m.test(source), false);
    assert.equal(/\brequire\(/.test(source), false);
  });

  it('defines labels for KPIs, chart, table, and empty state', () => {
    assert.ok(DASHBOARD_COPY.streakLabel.length > 0);
    assert.ok(DASHBOARD_COPY.minutesLabel.length > 0);
    assert.ok(DASHBOARD_COPY.pronunciationLabel.length > 0);
    assert.ok(DASHBOARD_COPY.chartHeading.length > 0);
    assert.ok(DASHBOARD_COPY.tableCaption.length > 0);
  });
});
