import { TOPIC_LIMITS } from '@echo-lingo/contracts';
import type { TopicDraft } from '@echo-lingo/contracts';

const WORD_PATTERN = /^[a-z]+(?:['-][a-z]+)*(?: [a-z]+(?:['-][a-z]+)*){0,2}$/;

export type DraftErrors = Record<string, string>;

function checkRange(value: string, min: number, max: number, label: string): string | undefined {
  const len = value.trim().length;
  if (len < min || len > max) return `${label} cần từ ${min} đến ${max} ký tự.`;
  return undefined;
}

function validateGoals(goals: readonly string[], errors: DraftErrors): void {
  if (goals.length < TOPIC_LIMITS.goals.min || goals.length > TOPIC_LIMITS.goals.max) {
    errors.goals = `Cần từ ${TOPIC_LIMITS.goals.min} đến ${TOPIC_LIMITS.goals.max} mục tiêu.`;
  }
  goals.forEach((goal, i) => {
    const msg = checkRange(goal, TOPIC_LIMITS.goal.min, TOPIC_LIMITS.goal.max, `Mục tiêu ${i + 1}`);
    if (msg) errors[`goal.${i}`] = msg;
  });
}

function validateWords(words: TopicDraft['targetWords'], errors: DraftErrors): void {
  if (words.length < TOPIC_LIMITS.words.min || words.length > TOPIC_LIMITS.words.max) {
    errors.words = `Cần từ ${TOPIC_LIMITS.words.min} đến ${TOPIC_LIMITS.words.max} từ mục tiêu.`;
  }
  const seen = new Set<string>();
  words.forEach((word, i) => {
    const text = word.text.trim().toLowerCase();
    if (!text || text.length > TOPIC_LIMITS.word.max || !WORD_PATTERN.test(text)) {
      errors[`word.${i}`] =
        `Từ ${i + 1} chỉ gồm 1–3 từ tiếng Anh (chữ cái, dấu nháy hoặc gạch nối).`;
      return;
    }
    if (seen.has(text)) {
      errors[`word.${i}`] = `Từ "${text}" bị trùng.`;
    }
    seen.add(text);
    const forms = word.forms.map((f) => f.trim().toLowerCase()).filter(Boolean);
    const badForm = forms.find((f) => !WORD_PATTERN.test(f));
    if (forms.length > TOPIC_LIMITS.forms.max || badForm) {
      errors[`word.${i}.forms`] = `Biến thể của "${text}" tối đa 6 từ hợp lệ.`;
    }
  });
}

/** Validates an edited draft in Vietnamese before calling `POST /api/topics`. */
export function validateDraft(draft: TopicDraft): DraftErrors {
  const errors: DraftErrors = {};
  const checks: [string, string, number, number, string][] = [
    ['title', draft.title, TOPIC_LIMITS.title.min, TOPIC_LIMITS.title.max, 'Tên chủ đề'],
    [
      'summaryVi',
      draft.summaryVi,
      TOPIC_LIMITS.summaryVi.min,
      TOPIC_LIMITS.summaryVi.max,
      'Tóm tắt',
    ],
    [
      'partnerRole',
      draft.scenario.partnerRole,
      TOPIC_LIMITS.role.min,
      TOPIC_LIMITS.role.max,
      'Vai của Sam',
    ],
    [
      'learnerRole',
      draft.scenario.learnerRole,
      TOPIC_LIMITS.role.min,
      TOPIC_LIMITS.role.max,
      'Vai của bạn',
    ],
    [
      'setting',
      draft.scenario.setting,
      TOPIC_LIMITS.setting.min,
      TOPIC_LIMITS.setting.max,
      'Bối cảnh',
    ],
  ];
  for (const [key, value, min, max, label] of checks) {
    const msg = checkRange(value, min, max, label);
    if (msg) errors[key] = msg;
  }
  validateGoals(draft.scenario.goals, errors);
  validateWords(draft.targetWords, errors);
  return errors;
}
