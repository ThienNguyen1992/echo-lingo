// T029 (feature 009, US6): kiểm tra cài đặt echo.avatar và hàm decideAvatar cho mọi tình huống fallback.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  AVATAR_NOTICE_MODEL_ERROR,
  AVATAR_NOTICE_NO_WEBGL,
  AVATAR_STORAGE_KEY,
  decideAvatar,
  readAvatarChoice,
  writeAvatarChoice,
} from './avatar-choice.ts';

const memory = (initial = {}) => {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
};

describe('cài đặt echo.avatar', () => {
  it('mặc định là auto, đọc ghi đúng auto/3d/2d và bỏ qua giá trị lạ', () => {
    assert.equal(AVATAR_STORAGE_KEY, 'echo.avatar');
    const storage = memory();
    assert.equal(readAvatarChoice(storage), 'auto');

    writeAvatarChoice(storage, '2d');
    assert.equal(storage.data['echo.avatar'], '2d');
    assert.equal(readAvatarChoice(storage), '2d');

    writeAvatarChoice(storage, '3d');
    assert.equal(readAvatarChoice(storage), '3d');

    storage.data['echo.avatar'] = 'vr';
    assert.equal(readAvatarChoice(storage), 'auto');
  });

  it('giữ mặc định auto và không văng lỗi khi storage bị chặn', () => {
    assert.equal(readAvatarChoice(undefined), 'auto');
    const blocked = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    assert.equal(readAvatarChoice(blocked), 'auto');
    assert.doesNotThrow(() => writeAvatarChoice(blocked, '2d'));
  });
});

describe('decideAvatar', () => {
  it('auto có đủ WebGL và mẫu hợp lệ thì dùng 3D không kèm thông báo', () => {
    assert.deepEqual(decideAvatar({ choice: 'auto', webgl: true, modelOk: true }), {
      mode: '3d',
      notice: null,
    });
  });

  it('auto không có WebGL thì lùi về 2D kèm thông báo ngắn', () => {
    assert.deepEqual(decideAvatar({ choice: 'auto', webgl: false, modelOk: true }), {
      mode: '2d',
      notice: AVATAR_NOTICE_NO_WEBGL,
    });
  });

  it('nạp mẫu lỗi thì lùi về 2D kèm thông báo ngắn (kể cả khi chọn auto hay 3d)', () => {
    assert.deepEqual(decideAvatar({ choice: 'auto', webgl: true, modelOk: false }), {
      mode: '2d',
      notice: AVATAR_NOTICE_MODEL_ERROR,
    });
    assert.deepEqual(decideAvatar({ choice: '3d', webgl: true, modelOk: false }), {
      mode: '2d',
      notice: AVATAR_NOTICE_MODEL_ERROR,
    });
  });

  it('ép chọn 2D thì luôn dùng 2D và không hiện thông báo', () => {
    assert.deepEqual(decideAvatar({ choice: '2d', webgl: true, modelOk: true }), {
      mode: '2d',
      notice: null,
    });
    assert.deepEqual(decideAvatar({ choice: '2d', webgl: false, modelOk: false }), {
      mode: '2d',
      notice: null,
    });
  });
});
