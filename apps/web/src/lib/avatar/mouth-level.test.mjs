// T025 (feature 009, US3): kiểm tra tính RMS, làm mượt attack/release, ngưỡng sàn và đóng miệng khi idle.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import {
  byteTimeDomainRms,
  MOUTH_ATTACK,
  MOUTH_FLOOR,
  MOUTH_RELEASE,
  mouthLevel,
} from './mouth-level.ts';

const bufferOf = (length, valueAt) => {
  const data = new Uint8Array(length);
  for (let i = 0; i < length; i += 1) data[i] = valueAt(i);
  return data;
};

describe('byteTimeDomainRms', () => {
  it('trả về 0 cho buffer rỗng hoặc im lặng tuyệt đối (128)', () => {
    assert.equal(byteTimeDomainRms(new Uint8Array(0)), 0);
    assert.equal(byteTimeDomainRms(new Uint8Array(256).fill(128)), 0);
  });

  it('tính đúng RMS cho tín hiệu đối xứng quanh 128', () => {
    // Biên độ +-64 quanh 128 => |centered| = 0.5 => RMS = 0.5
    const steady = bufferOf(128, (i) => (i % 2 === 0 ? 192 : 64));
    assert.equal(byteTimeDomainRms(steady), 0.5);
  });
});

describe('mouthLevel', () => {
  const silence = new Uint8Array(256).fill(128);
  const quietNoise = bufferOf(256, (i) => (i % 2 === 0 ? 130 : 126)); // ~0.0156 < 0.02
  const loud = bufferOf(256, (i) => (i % 2 === 0 ? 255 : 1)); // gần 1.0

  it('giữ miệng đóng khi im lặng hoặc nhiễu dưới ngưỡng sàn 0.02', () => {
    assert.equal(MOUTH_FLOOR, 0.02);
    assert.equal(mouthLevel({ previous: 0, samples: silence, active: true }), 0);
    assert.equal(mouthLevel({ previous: 0, samples: quietNoise, active: true }), 0);
  });

  it('mở nhanh theo attack 0.6 và tiến tới mức âm to đều', () => {
    assert.equal(MOUTH_ATTACK, 0.6);
    const rms = byteTimeDomainRms(loud);
    const first = mouthLevel({ previous: 0, samples: loud, active: true });
    assert.ok(Math.abs(first - rms * 0.6) < 1e-6);

    let level = 0;
    for (let i = 0; i < 12; i += 1) {
      level = mouthLevel({ previous: level, samples: loud, active: true });
    }
    assert.ok(level > 0.9 && level <= 1);
  });

  it('nhả miệng về 0 trong dưới 0.3 giây khi ngừng phát âm', () => {
    assert.equal(MOUTH_RELEASE, 0.25);
    let level = 1;
    let frames = 0;
    // 18 khung ở 60 fps = 0.30 giây; nhả 0.25 đưa về dưới 0.02 ở khung 14 (~0.233 giây).
    while (level > 0 && frames < 18) {
      level = mouthLevel({ previous: level, samples: silence, active: true });
      frames += 1;
    }
    assert.equal(level, 0);
    assert.ok(frames < 18, `cần khép trước 18 khung (0.3 s), thực tế: ${frames}`);
  });

  it('khép đúng hạn dưới 0.3 giây kể cả ở tốc độ 30 fps', () => {
    let level = 1;
    let elapsedMs = 0;
    const stepMs = 1000 / 30;
    while (level > 0 && elapsedMs < 300) {
      level = mouthLevel({ previous: level, samples: silence, active: true, dtMs: stepMs });
      elapsedMs += stepMs;
    }
    assert.equal(level, 0);
    assert.ok(elapsedMs < 300);
  });

  it('đóng miệng ngay lập tức khi idle dù âm thanh hoặc mức trước đó cao', () => {
    assert.equal(mouthLevel({ previous: 0.9, samples: loud, active: false }), 0);
    assert.equal(mouthLevel({ previous: 0.5, samples: silence, active: false }), 0);
  });
});
