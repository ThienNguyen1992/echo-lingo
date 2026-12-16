// T015 (feature 012): the names and Vietnamese descriptions of the three correction modes.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { DEFAULT_MODE, MODE_COPY, MODE_ORDER, modeName } from './mode-copy.ts';

describe('correction mode copy', () => {
  it('has the three modes in the order fluency, balanced, accuracy', () => {
    assert.deepEqual([...MODE_ORDER], ['fluency_first', 'balanced', 'accuracy_first']);
    assert.deepEqual(Object.keys(MODE_COPY).sort(), [...MODE_ORDER].sort());
  });

  it('names them in Vietnamese', () => {
    assert.equal(MODE_COPY.fluency_first.name, 'Ưu tiên trôi chảy');
    assert.equal(MODE_COPY.balanced.name, 'Cân bằng');
    assert.equal(MODE_COPY.accuracy_first.name, 'Ưu tiên chính xác');
  });

  it('describes each mode with a sentence of its own', () => {
    const texts = MODE_ORDER.map((mode) => MODE_COPY[mode].description);
    for (const text of texts) {
      assert.ok(text.length > 30, text);
      assert.match(text, /[ạảãàáâấầẩẫậăắằẳẵặẹẻẽèéêếềểễệ]/u);
    }
    assert.equal(new Set(texts).size, 3);
  });

  it('says what each mode does about cards and the report', () => {
    assert.match(MODE_COPY.fluency_first.description, /không ngắt/);
    assert.match(MODE_COPY.fluency_first.description, /báo cáo/);
    assert.match(MODE_COPY.balanced.description, /đổi nghĩa/);
    assert.match(MODE_COPY.balanced.description, /một thẻ/);
    assert.match(MODE_COPY.accuracy_first.description, /từng lỗi/);
  });

  it('Fluency First promises no interruption and every mistake kept for the report', () => {
    const text = MODE_COPY.fluency_first.description;
    assert.match(text, /không ngắt lời/);
    assert.match(text, /Mọi lỗi được lưu lại/);
    assert.match(text, /báo cáo cuối buổi/);
    assert.doesNotMatch(text, /thẻ/); // it never mentions cards: none are shown
  });

  it('starts everybody in Balanced', () => {
    assert.equal(DEFAULT_MODE, 'balanced');
    assert.equal(modeName(undefined), 'Cân bằng');
    assert.equal(modeName('accuracy_first'), 'Ưu tiên chính xác');
  });

  it('reads an unknown mode as the default', () => {
    assert.equal(modeName('something_else'), 'Cân bằng');
  });
});
