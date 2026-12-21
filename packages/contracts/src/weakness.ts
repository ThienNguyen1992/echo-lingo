import { z } from 'zod';

import { MISTAKE_LIMITS, MistakeKind } from './corrections.js';
import type { MistakeCategory as MistakeCategoryType } from './corrections.js';
import { SessionLengthMin } from './session-plan.js';

/**
 * Feature 014 (specs/014-weakness-practice/data-model.md, contracts/rest-and-errors.md):
 * điểm yếu lặp lại qua nhiều buổi và buổi luyện tập trung theo điểm yếu.
 *
 * Hai kiểu khoá (research R3, R6):
 * - Khoá trong danh sách điểm yếu (`Weakness.key`, `ImprovedWeakness.key`) có dạng
 *   `cat:<category>` hoặc `pron:<từ>`.
 * - Khoá trong `focus` và cột `sessions.weakness_focus` (`WeaknessKey`) là khoá trần
 *   (`tense`, …, hoặc `pronunciation`), không bao giờ là `other`.
 */

/** Giới hạn cố định: 5 điểm yếu / 3 đã cải thiện / 2 ví dụ / 5 từ ôn / 5 câu phát âm (FR-004..FR-018). */
export const WEAKNESS_LIMITS = {
  maxWeaknesses: 5,
  maxImproved: 3,
  maxExamples: 2,
  maxReviewWords: 5,
  maxPronunciation: 5,
  historyDays: 30,
  maxHistorySessions: 20,
  minHistorySessions: 3,
  qualifySessions: 3,
  qualifyRecentSessions: 2,
  recentTrendSessions: 3,
  improvedRecentSessions: 5,
  minHistoryForImproved: 6,
  maxFocusKeys: 2,
  maxWordLength: 40,
  pronunciationText: { min: 3, max: 200 },
} as const;

/** Mọi `MistakeCategory` trừ `other`: nhóm lỗi quá chung nên không tạo điểm yếu (FR-003). */
export const WEAKNESS_CATEGORY_KEYS = [
  'tense',
  'subject_verb_agreement',
  'article',
  'preposition',
  'word_order',
  'plural_noun',
  'pronoun',
  'word_choice',
  'collocation',
  'conjunction',
  'modal_verb',
  'comparison',
  'question_form',
] as const satisfies readonly Exclude<MistakeCategoryType, 'other'>[];

export const WeaknessCategoryKey = z.enum(WEAKNESS_CATEGORY_KEYS);
export type WeaknessCategoryKey = z.infer<typeof WeaknessCategoryKey>;

/** Khoá trần dùng trong `PracticePreview.focus`, `sessions.weakness_focus` và báo cáo. */
export const WEAKNESS_KEYS = [...WEAKNESS_CATEGORY_KEYS, 'pronunciation'] as const;
export const WeaknessKey = z.enum(WEAKNESS_KEYS);
export type WeaknessKey = z.infer<typeof WeaknessKey>;

/** Tên tiếng Việt cố định dùng chung cho server và web (research R11). */
export const WEAKNESS_NAMES_VI: Record<WeaknessKey, string> = {
  tense: 'Thì của động từ',
  subject_verb_agreement: 'Hòa hợp chủ – vị',
  article: 'Mạo từ (a, an, the)',
  preposition: 'Giới từ',
  word_order: 'Trật tự từ',
  plural_noun: 'Danh từ số nhiều',
  pronoun: 'Đại từ',
  word_choice: 'Dùng từ',
  collocation: 'Kết hợp từ tự nhiên',
  conjunction: 'Từ nối',
  modal_verb: 'Động từ khuyết thiếu',
  comparison: 'So sánh',
  question_form: 'Cách đặt câu hỏi',
  pronunciation: 'Phát âm',
};

/** Gợi ý tình huống ngắn bằng tiếng Việt trên màn hình xem trước (research R4, R11). */
export const WEAKNESS_HINTS_VI: Record<WeaknessKey, string> = {
  tense: 'Kể về chuyện đã xảy ra hoặc kế hoạch sắp tới',
  subject_verb_agreement: 'Đổi ngôi kể giữa tôi, một người bạn và cả nhóm',
  article: 'Mô tả đồ vật quen thuộc và nơi chốn lần đầu nhắc tới',
  preposition: 'Chỉ đường, hẹn giờ gặp mặt và nói về địa điểm',
  word_order: 'Đặt câu hỏi lịch sự và nối ý thành câu đầy đủ',
  plural_noun: 'Đi mua sắm, đếm món đồ và kể thói quen hằng ngày',
  pronoun: 'Kể chuyện về nhiều người quen mà không lặp lại tên',
  word_choice: 'Diễn đạt cảm xúc và sở thích hằng ngày tự nhiên hơn',
  collocation: 'Trò chuyện về học tập và công việc theo cụm quen thuộc',
  conjunction: 'Giải thích lý do và nối hai ý tương phản',
  modal_verb: 'Xin phép, đưa lời khuyên và bàn kế hoạch cùng bạn',
  comparison: 'So sánh hai lựa chọn, quán quen hoặc hai thành phố',
  question_form: 'Hỏi thăm thông tin và duy trì hội thoại hai chiều',
  pronunciation: 'Luyện nói lại các câu có từ hay phát âm nhầm',
};

const CATEGORY_KEY_SET: ReadonlySet<string> = new Set(WEAKNESS_CATEGORY_KEYS);

/**
 * Khoá của một mục trong danh sách (`cat:<category>` trừ `other`, hoặc `pron:<từ>` ≤ 40 ký tự).
 * Khác với `WeaknessKey` trần lưu trong `focus` và `sessions.weakness_focus`.
 */
export const WeaknessListKey = z.string().refine((value) => {
  if (value.startsWith('cat:')) return CATEGORY_KEY_SET.has(value.slice(4));
  if (value.startsWith('pron:')) {
    const word = value.slice(5);
    return word.length >= 1 && word.length <= WEAKNESS_LIMITS.maxWordLength && word.trim() === word;
  }
  return false;
}, 'Khoá điểm yếu phải có dạng cat:<category> hoặc pron:<từ>');
export type WeaknessListKey = z.infer<typeof WeaknessListKey>;

export const WEAKNESS_TRENDS = ['better', 'same', 'worse'] as const;
export const WeaknessTrend = z.enum(WEAKNESS_TRENDS);
export type WeaknessTrend = z.infer<typeof WeaknessTrend>;

const bounded = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

/** Một câu dẫn chứng nguyên văn từ báo cáo đã lưu (FR-006, SC-002). */
export const WeaknessExample = z.object({
  said: bounded(MISTAKE_LIMITS.said),
  corrected: bounded(MISTAKE_LIMITS.corrected),
  explanationVi: bounded(MISTAKE_LIMITS.explanationVi),
});
export type WeaknessExample = z.infer<typeof WeaknessExample>;

/** Một điểm yếu trong danh sách trả về từ `GET /api/weaknesses`. */
export const Weakness = z.object({
  key: WeaknessListKey,
  kind: MistakeKind,
  nameVi: z.string().trim().min(1),
  sessionCount: z.int().min(1).max(WEAKNESS_LIMITS.maxHistorySessions),
  historySize: z.int().min(1).max(WEAKNESS_LIMITS.maxHistorySessions),
  lastSeenAt: z.iso.datetime(),
  trend: WeaknessTrend,
  examples: z.array(WeaknessExample).min(1).max(WEAKNESS_LIMITS.maxExamples),
});
export type Weakness = z.infer<typeof Weakness>;

/** Một điểm yếu từng gặp ở các buổi cũ hơn và vắng mặt trong 5 buổi mới nhất (FR-008). */
export const ImprovedWeakness = z.object({
  key: WeaknessListKey,
  nameVi: z.string().trim().min(1),
  sessionCount: z.int().min(1).max(WEAKNESS_LIMITS.maxHistorySessions),
});
export type ImprovedWeakness = z.infer<typeof ImprovedWeakness>;

/** `GET /api/weaknesses` response (contracts/rest-and-errors.md). */
export const WeaknessProfile = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ok'),
    historySize: z
      .int()
      .min(WEAKNESS_LIMITS.minHistorySessions)
      .max(WEAKNESS_LIMITS.maxHistorySessions),
    needed: z.literal(0),
    weaknesses: z.array(Weakness).max(WEAKNESS_LIMITS.maxWeaknesses),
    improved: z.array(ImprovedWeakness).max(WEAKNESS_LIMITS.maxImproved),
  }),
  z.object({
    status: z.literal('not_enough'),
    historySize: z
      .int()
      .min(0)
      .max(WEAKNESS_LIMITS.minHistorySessions - 1),
    needed: z.int().min(1).max(WEAKNESS_LIMITS.minHistorySessions),
    weaknesses: z.array(Weakness).length(0),
    improved: z.array(ImprovedWeakness).length(0),
  }),
]);
export type WeaknessProfile = z.infer<typeof WeaknessProfile>;

/** Một trọng tâm trên màn hình xem trước (dùng `WeaknessKey` trần). */
export const PracticeFocusItem = z.object({
  key: WeaknessKey,
  nameVi: z.string().trim().min(1),
  hintVi: z.string().trim().min(1),
});
export type PracticeFocusItem = z.infer<typeof PracticeFocusItem>;

/** Một câu mẫu để mở màn hình luyện phát âm 008 (research R8). */
export const PronunciationPracticeItem = z.object({
  text: bounded(WEAKNESS_LIMITS.pronunciationText),
  word: z.string().trim().min(1).max(WEAKNESS_LIMITS.maxWordLength),
});
export type PronunciationPracticeItem = z.infer<typeof PronunciationPracticeItem>;

/** `GET /api/weaknesses/practice/preview` response (stateless, FR-013). */
export const PracticePreview = z
  .object({
    canStart: z.boolean(),
    focus: z.array(PracticeFocusItem).max(WEAKNESS_LIMITS.maxFocusKeys),
    reviewWords: z.array(z.string().trim().min(1).max(120)).max(WEAKNESS_LIMITS.maxReviewWords),
    pronunciation: z.array(PronunciationPracticeItem).max(WEAKNESS_LIMITS.maxPronunciation),
  })
  .refine((v) => (v.canStart ? v.focus.length >= 1 : v.focus.length === 0), {
    message: 'focus phải có 1–2 mục khi canStart = true và rỗng khi canStart = false',
  });
export type PracticePreview = z.infer<typeof PracticePreview>;

/** `POST /api/weaknesses/practice` body (strict, nhận độ dài buổi học tuỳ chọn). */
export const StartWeaknessPracticeRequest = z.strictObject({
  lengthMin: SessionLengthMin.optional(),
});
export type StartWeaknessPracticeRequest = z.infer<typeof StartWeaknessPracticeRequest>;

/** Số lỗi còn lại cho một trọng tâm trong báo cáo buổi luyện (FR-022). */
export const WeaknessPracticeReportItem = z.object({
  key: WeaknessKey,
  nameVi: z.string().trim().min(1),
  count: z.int().min(0),
});
export type WeaknessPracticeReportItem = z.infer<typeof WeaknessPracticeReportItem>;

/** Khối tuỳ chọn `weaknessPractice` trong báo cáo phiên `ready` (US3). */
export const WeaknessPracticeReport = z.object({
  items: z.array(WeaknessPracticeReportItem).min(1).max(WEAKNESS_LIMITS.maxFocusKeys),
  improved: z.array(WeaknessKey).max(WEAKNESS_LIMITS.maxFocusKeys),
});
export type WeaknessPracticeReport = z.infer<typeof WeaknessPracticeReport>;
