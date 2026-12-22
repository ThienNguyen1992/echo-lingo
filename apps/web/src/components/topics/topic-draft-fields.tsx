'use client';

import { TOPIC_CATEGORIES, TOPIC_LEVELS, TOPIC_LIMITS } from '@echo-lingo/contracts';
import type { TopicDraft, TopicLevel } from '@echo-lingo/contracts';

import { PARTNER_NAME } from '@/lib/conversation/messages';
import type { DraftErrors } from '@/lib/topics/draft-validation';
import { CATEGORY_LABEL } from '@/lib/topics/topic-copy';

function FieldHint({ error }: { error?: string }) {
  return error ? <p className="text-xs text-destructive">{error}</p> : null;
}

export function BasicFields({
  draft,
  errors,
  onChange,
}: {
  draft: TopicDraft;
  errors: DraftErrors;
  onChange: (next: TopicDraft) => void;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="flex flex-col gap-1 sm:col-span-2">
        <label htmlFor="draft-title" className="text-sm font-medium">
          Tên chủ đề
        </label>
        <input
          id="draft-title"
          value={draft.title}
          onChange={(e) => onChange({ ...draft, title: e.target.value })}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        />
        <FieldHint error={errors.title} />
      </div>
      <div className="flex flex-col gap-1 sm:col-span-2">
        <label htmlFor="draft-summary" className="text-sm font-medium">
          Tóm tắt
        </label>
        <input
          id="draft-summary"
          value={draft.summaryVi}
          onChange={(e) => onChange({ ...draft, summaryVi: e.target.value })}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        />
        <FieldHint error={errors.summaryVi} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="draft-level" className="text-sm font-medium">
          Trình độ
        </label>
        <select
          id="draft-level"
          value={draft.level}
          onChange={(e) => onChange({ ...draft, level: e.target.value as TopicLevel })}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        >
          {TOPIC_LEVELS.map((lv) => (
            <option key={lv} value={lv}>
              {lv}
            </option>
          ))}
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="draft-category" className="text-sm font-medium">
          Nhóm
        </label>
        <select
          id="draft-category"
          value={draft.category}
          onChange={(e) =>
            onChange({ ...draft, category: e.target.value as TopicDraft['category'] })
          }
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        >
          {TOPIC_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_LABEL[cat]}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

export function ScenarioFields({
  draft,
  errors,
  onChange,
}: {
  draft: TopicDraft;
  errors: DraftErrors;
  onChange: (next: TopicDraft) => void;
}) {
  const { scenario } = draft;
  const setScenario = (patch: Partial<TopicDraft['scenario']>) =>
    onChange({ ...draft, scenario: { ...scenario, ...patch } });
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <label htmlFor="draft-partner-role" className="text-sm font-medium">
          Vai của {PARTNER_NAME}
        </label>
        <input
          id="draft-partner-role"
          value={scenario.partnerRole}
          onChange={(e) => setScenario({ partnerRole: e.target.value })}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        />
        <FieldHint error={errors.partnerRole} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="draft-learner-role" className="text-sm font-medium">
          Vai của bạn
        </label>
        <input
          id="draft-learner-role"
          value={scenario.learnerRole}
          onChange={(e) => setScenario({ learnerRole: e.target.value })}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        />
        <FieldHint error={errors.learnerRole} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="draft-setting" className="text-sm font-medium">
          Bối cảnh
        </label>
        <textarea
          id="draft-setting"
          rows={2}
          value={scenario.setting}
          onChange={(e) => setScenario({ setting: e.target.value })}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        />
        <FieldHint error={errors.setting} />
      </div>
    </div>
  );
}

export function GoalsField({
  draft,
  errors,
  onChange,
}: {
  draft: TopicDraft;
  errors: DraftErrors;
  onChange: (next: TopicDraft) => void;
}) {
  const { goals } = draft.scenario;
  const setGoals = (next: string[]) =>
    onChange({ ...draft, scenario: { ...draft.scenario, goals: next } });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Mục tiêu ({goals.length}/4)</span>
        {goals.length < TOPIC_LIMITS.goals.max && (
          <button
            type="button"
            onClick={() => setGoals([...goals, ''])}
            className="text-xs underline"
          >
            + Thêm mục tiêu
          </button>
        )}
      </div>
      <FieldHint error={errors.goals} />
      {goals.map((goal, i) => (
        <div key={i} className="flex flex-col gap-1">
          <div className="flex gap-2">
            <input
              aria-label={`Mục tiêu ${i + 1}`}
              value={goal}
              onChange={(e) => setGoals(goals.map((g, j) => (j === i ? e.target.value : g)))}
              className="flex-1 rounded-lg border bg-card px-3 py-1.5 text-sm"
            />
            {goals.length > TOPIC_LIMITS.goals.min && (
              <button
                type="button"
                onClick={() => setGoals(goals.filter((_, j) => j !== i))}
                className="rounded-lg border bg-card px-2.5 text-xs text-muted-foreground hover:bg-accent"
              >
                Xóa
              </button>
            )}
          </div>
          <FieldHint error={errors[`goal.${i}`]} />
        </div>
      ))}
    </div>
  );
}

export function WordsField({
  draft,
  errors,
  onChange,
}: {
  draft: TopicDraft;
  errors: DraftErrors;
  onChange: (next: TopicDraft) => void;
}) {
  const words = draft.targetWords;
  const setWords = (next: TopicDraft['targetWords']) => onChange({ ...draft, targetWords: next });
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium">Từ mục tiêu ({words.length}/10)</span>
        {words.length < TOPIC_LIMITS.words.max && (
          <button
            type="button"
            onClick={() => setWords([...words, { text: '', forms: [] }])}
            className="text-xs underline"
          >
            + Thêm từ
          </button>
        )}
      </div>
      <FieldHint error={errors.words} />
      {words.map((word, i) => (
        <div key={i} className="flex flex-col gap-1">
          <div className="flex flex-wrap gap-2">
            <input
              aria-label={`Từ ${i + 1}`}
              value={word.text}
              placeholder="Ví dụ: receipt"
              onChange={(e) =>
                setWords(words.map((w, j) => (j === i ? { ...w, text: e.target.value } : w)))
              }
              className="min-w-36 flex-1 rounded-lg border bg-card px-3 py-1.5 text-sm"
            />
            <input
              aria-label={`Biến thể ${i + 1}`}
              value={word.forms.join(', ')}
              placeholder="Biến thể bất quy tắc (tùy chọn)"
              onChange={(e) => {
                const forms = e.target.value.split(',').map((s) => s.trimStart());
                setWords(words.map((w, j) => (j === i ? { ...w, forms } : w)));
              }}
              className="min-w-44 flex-1 rounded-lg border bg-card px-3 py-1.5 text-sm"
            />
            {words.length > TOPIC_LIMITS.words.min && (
              <button
                type="button"
                onClick={() => setWords(words.filter((_, j) => j !== i))}
                className="rounded-lg border bg-card px-2.5 text-xs text-muted-foreground hover:bg-accent"
              >
                Xóa
              </button>
            )}
          </div>
          <FieldHint error={errors[`word.${i}`] ?? errors[`word.${i}.forms`]} />
        </div>
      ))}
    </div>
  );
}
