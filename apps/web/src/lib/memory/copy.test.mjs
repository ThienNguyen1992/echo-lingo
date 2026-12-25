import assert from 'node:assert/strict';
import { it } from 'node:test';

import { MEMORY_COPY, memoryDate } from './copy.ts';

it('the question says what is remembered and where to change it (FR-015)', () => {
  assert.match(MEMORY_COPY.question, /sở thích/);
  assert.ok(MEMORY_COPY.question.includes(MEMORY_COPY.pageTitle));
  assert.match(MEMORY_COPY.question, /Cài đặt/);
});

it('shows a date the Vietnamese way', () => {
  assert.equal(memoryDate('2026-12-23T05:00:00.000Z'), '23/12/26');
});
