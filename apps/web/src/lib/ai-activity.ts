import type { AiCall, AiOutcome } from '@echo-lingo/contracts';

export const OUTCOME_VI: Record<AiOutcome, string> = {
  ok: 'Trả lời được',
  rate_limited: 'Hết lượt miễn phí',
  unavailable: 'Lỗi',
  blocked: 'Từ chối trả lời',
  timeout: 'Quá thời gian',
  stopped: 'Bị dừng',
};

const PURPOSE_VI: Record<string, string> = {
  opener: 'Câu mở đầu',
  reply: 'Trả lời người học',
  topic_draft: 'Soạn chủ đề',
  topic_review: 'Duyệt chủ đề',
  correction_analysis: 'Tìm lỗi sai',
  correction_rewrite: 'Viết lại câu cho đúng',
  correction_check: 'Kiểm tra câu sửa',
  correction_note: 'Chọn lời giải thích lỗi',
  report_analysis: 'Viết báo cáo',
  report_practice: 'Soạn bài luyện',
  memory_facts: 'Tìm điều cần nhớ',
  reply_hint: 'Gợi ý câu trả lời',
  explanation_check: 'Kiểm tra lời giải thích',
  word_meaning: 'Nghĩa của từ',
};

/** A purpose the page does not know yet shows its own name. */
export const purposeVi = (purpose: string): string => PURPOSE_VI[purpose] ?? purpose;

export interface ModelSummary {
  model: string;
  fallback: boolean;
  calls: number;
  answered: number;
  /** Of the answered calls; null when there is none. */
  medianMs: number | null;
  slowestMs: number | null;
}

/** One row per model, the most used first. A call that was stopped says nothing about the model. */
export function summarize(calls: readonly AiCall[]): ModelSummary[] {
  const groups = new Map<string, AiCall[]>();
  for (const call of calls) {
    if (call.outcome === 'stopped') continue;
    const key = `${call.model} ${call.fallback}`;
    groups.set(key, [...(groups.get(key) ?? []), call]);
  }
  return [...groups.values()]
    .map((group) => {
      const times = group
        .filter((call) => call.outcome === 'ok')
        .map((call) => call.ms)
        .sort((a, b) => a - b);
      return {
        model: group[0]?.model ?? '',
        fallback: group[0]?.fallback ?? false,
        calls: group.length,
        answered: times.length,
        medianMs: times[Math.floor((times.length - 1) / 2)] ?? null,
        slowestMs: times.at(-1) ?? null,
      };
    })
    .sort((a, b) => b.calls - a.calls);
}

/** "0,8 giây" */
export const secondsVi = (ms: number | null): string =>
  ms === null
    ? '–'
    : `${(ms / 1000).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} giây`;
