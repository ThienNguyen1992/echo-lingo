/**
 * T025 (research R8): hàm thuần tính mức mở miệng từ buffer time-domain dạng byte của AnalyserNode.
 * Không dùng import để `node --test` chạy trực tiếp bằng cơ chế tách type của Node.
 */
export const MOUTH_ATTACK = 0.6;
export const MOUTH_RELEASE = 0.25;
export const MOUTH_FLOOR = 0.02;
/** Giọng Kokoro thật có RMS cao nhất khoảng 0.2: nhân lên để miệng mở gần hết cỡ. */
export const MOUTH_GAIN = 4.5;

const FRAME_MS = 1000 / 60;
const MAX_DT_MS = 100;

/** Tính giá trị RMS chuẩn hoá trong khoảng [0, 1] từ buffer dạng byte (128 là mức 0). */
export function byteTimeDomainRms(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const centered = ((samples[i] ?? 128) - 128) / 128;
    sum += centered * centered;
  }
  return Math.min(1, Math.sqrt(sum / samples.length));
}

function effectiveRate(baseRate: number, dtMs: number): number {
  const frames = Math.max(0.25, Math.min(dtMs, MAX_DT_MS) / FRAME_MS);
  return frames === 1 ? baseRate : 1 - (1 - baseRate) ** frames;
}

export interface MouthLevelInput {
  previous: number;
  samples: ArrayLike<number>;
  /** Khi false (idle hoặc dừng phát), miệng đóng về 0 ngay lập tức. */
  active: boolean;
  /** Thời gian trôi qua giữa hai khung hình (ms); mặc định là 1 khung 60 Hz. */
  dtMs?: number;
}

/**
 * Làm mượt độ mở miệng [0, 1] cho một khung hình:
 * mở nhanh (attack 0.6), khép êm (release 0.25), lọc nhiễu dưới 0.02, đóng ngay khi idle.
 */
export function mouthLevel({
  previous,
  samples,
  active,
  dtMs = FRAME_MS,
}: MouthLevelInput): number {
  if (!active) return 0;
  const raw = byteTimeDomainRms(samples);
  const target = raw < MOUTH_FLOOR ? 0 : raw;
  const prev = Math.max(0, Math.min(1, previous));
  const rate = effectiveRate(target > prev ? MOUTH_ATTACK : MOUTH_RELEASE, dtMs);
  const next = prev + rate * (target - prev);
  if (target === 0 && next < MOUTH_FLOOR) return 0;
  return Math.max(0, Math.min(1, next));
}
