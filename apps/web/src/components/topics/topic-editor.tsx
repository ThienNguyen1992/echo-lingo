'use client';

import { TOPIC_CATEGORIES, TOPIC_LEVELS, TOPIC_LIMITS, topicLevelOf } from '@echo-lingo/contracts';
import type { TopicDraft, TopicLevel } from '@echo-lingo/contracts';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { PARTNER_NAME } from '@/lib/conversation/messages';
import { validateDraft } from '@/lib/topics/draft-validation';
import type { DraftErrors } from '@/lib/topics/draft-validation';
import { limitReachedText, refusalText } from '@/lib/topics/refusal-text';
import { createTopic, createTopicDraft, startTopic } from '@/lib/topics/topic-api';
import { CATEGORY_LABEL, topicErrorText } from '@/lib/topics/topic-copy';

interface DraftFailure {
  message: string;
  retryable: boolean;
}

const RETRYABLE_CODES = new Set(['LLM_UNAVAILABLE', 'LLM_RATE_LIMITED']);

function mapDraftError(failure: unknown): DraftFailure {
  if (!(failure instanceof ApiError)) {
    return { message: topicErrorText('UPSTREAM_UNAVAILABLE'), retryable: true };
  }
  const code = failure.body?.code ?? 'UPSTREAM_UNAVAILABLE';
  const details = (failure.body?.details ?? {}) as Record<string, unknown>;
  if (code === 'TOPIC_REJECTED') {
    const reason = typeof details.reason === 'string' ? details.reason : '';
    return { message: refusalText(reason), retryable: false };
  }
  if (code === 'TOPIC_LIMIT_REACHED') {
    const sec = typeof details.retryAfterSec === 'number' ? details.retryAfterSec : 60;
    return { message: limitReachedText(sec), retryable: false };
  }
  return { message: topicErrorText(code), retryable: RETRYABLE_CODES.has(code) };
}

/** T058 (FR-016..FR-020): create an own topic from a short idea, review/edit, and start. */
export function TopicEditor() {
  const { user } = useAuth();
  const [request, setRequest] = useState('');
  const [level, setLevel] = useState<TopicLevel>(() =>
    topicLevelOf(user?.profile.cefrLevel ?? 'B1'),
  );
  const [draft, setDraft] = useState<TopicDraft | null>(null);
  const [generating, setGenerating] = useState(false);
  const [failure, setFailure] = useState<DraftFailure | null>(null);

  const generate = async () => {
    const trimmed = request.trim();
    if (trimmed.length < TOPIC_LIMITS.request.min || trimmed.length > TOPIC_LIMITS.request.max) {
      setFailure({
        message: `Mô tả chủ đề cần từ ${TOPIC_LIMITS.request.min} đến ${TOPIC_LIMITS.request.max} ký tự.`,
        retryable: false,
      });
      return;
    }
    setGenerating(true);
    setFailure(null);
    try {
      const next = await createTopicDraft({ request: trimmed, level });
      setDraft(next);
    } catch (err) {
      setFailure(mapDraftError(err));
    } finally {
      setGenerating(false);
    }
  };

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <Link href="/topics" className="w-fit text-sm text-muted-foreground underline">
        ← Tất cả chủ đề
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">Tạo chủ đề của riêng bạn</h1>
        <p className="text-sm text-muted-foreground">
          Nhập tình huống bạn muốn luyện (bằng tiếng Việt hoặc tiếng Anh), xem lại rồi bắt đầu nói.
        </p>
      </header>
      {draft ? (
        <DraftForm draft={draft} onChange={setDraft} onBack={() => setDraft(null)} />
      ) : (
        <RequestForm
          request={request}
          level={level}
          generating={generating}
          failure={failure}
          onRequest={setRequest}
          onLevel={setLevel}
          onSubmit={() => void generate()}
        />
      )}
    </section>
  );
}

function RequestForm({
  request,
  level,
  generating,
  failure,
  onRequest,
  onLevel,
  onSubmit,
}: {
  request: string;
  level: TopicLevel;
  generating: boolean;
  failure: DraftFailure | null;
  onRequest: (v: string) => void;
  onLevel: (v: TopicLevel) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border p-5"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="flex flex-col gap-1.5">
        <label htmlFor="topic-request" className="text-sm font-medium">
          Bạn muốn luyện tình huống gì?
        </label>
        <textarea
          id="topic-request"
          rows={3}
          value={request}
          onChange={(e) => onRequest(e.target.value)}
          placeholder="Ví dụ: trả lại điện thoại bị hỏng ở cửa hàng"
          className="rounded-md border bg-background px-3 py-2 text-sm"
        />
      </div>
      <div className="flex flex-col gap-1.5 sm:w-44">
        <label htmlFor="topic-level" className="text-sm font-medium">
          Trình độ
        </label>
        <select
          id="topic-level"
          value={level}
          onChange={(e) => onLevel(e.target.value as TopicLevel)}
          className="rounded-md border bg-background px-3 py-2 text-sm"
        >
          {TOPIC_LEVELS.map((lv) => (
            <option key={lv} value={lv}>
              {lv}
            </option>
          ))}
        </select>
      </div>
      {failure && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">
          <span>{failure.message}</span>
          {failure.retryable && (
            <button type="button" onClick={onSubmit} className="underline">
              Thử lại
            </button>
          )}
        </div>
      )}
      <button
        type="submit"
        disabled={generating}
        className="w-fit rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {generating ? 'Đang tạo bản nháp…' : 'Tạo bản nháp'}
      </button>
    </form>
  );
}

function DraftForm({
  draft,
  onChange,
  onBack,
}: {
  draft: TopicDraft;
  onChange: (next: TopicDraft) => void;
  onBack: () => void;
}) {
  const router = useRouter();
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const start = async () => {
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const normalized: TopicDraft = {
        ...draft,
        targetWords: draft.targetWords.map((w) => ({
          text: w.text.trim().toLowerCase(),
          forms: w.forms.map((f) => f.trim().toLowerCase()).filter(Boolean),
        })),
      };
      const saved = await createTopic(normalized);
      const session = await startTopic(saved);
      router.push(`/talk/${session.id}`);
    } catch (err) {
      setSubmitError(mapDraftError(err).message);
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-5 rounded-lg border p-5"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <BasicFields draft={draft} errors={errors} onChange={onChange} />
      <ScenarioFields draft={draft} errors={errors} onChange={onChange} />
      <GoalsField draft={draft} errors={errors} onChange={onChange} />
      <WordsField draft={draft} errors={errors} onChange={onChange} />
      {submitError && (
        <p role="alert" className="text-sm text-destructive">
          {submitError}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? 'Đang bắt đầu…' : 'Bắt đầu'}
        </button>
        <button
          type="button"
          onClick={onBack}
          disabled={saving}
          className="rounded-md border px-4 py-2 text-sm hover:bg-muted disabled:opacity-50"
        >
          Đổi ý tưởng khác
        </button>
      </div>
    </form>
  );
}

function FieldHint({ error }: { error?: string }) {
  return error ? <p className="text-xs text-destructive">{error}</p> : null;
}

function BasicFields({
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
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

function ScenarioFields({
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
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
          className="rounded-md border bg-background px-3 py-2 text-sm"
        />
        <FieldHint error={errors.setting} />
      </div>
    </div>
  );
}

function GoalsField({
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
              className="flex-1 rounded-md border bg-background px-3 py-1.5 text-sm"
            />
            {goals.length > TOPIC_LIMITS.goals.min && (
              <button
                type="button"
                onClick={() => setGoals(goals.filter((_, j) => j !== i))}
                className="rounded-md border px-2.5 text-xs text-muted-foreground hover:bg-muted"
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

function WordsField({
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
              className="min-w-36 flex-1 rounded-md border bg-background px-3 py-1.5 text-sm"
            />
            <input
              aria-label={`Biến thể ${i + 1}`}
              value={word.forms.join(', ')}
              placeholder="Biến thể bất quy tắc (tùy chọn)"
              onChange={(e) => {
                const forms = e.target.value.split(',').map((s) => s.trimStart());
                setWords(words.map((w, j) => (j === i ? { ...w, forms } : w)));
              }}
              className="min-w-44 flex-1 rounded-md border bg-background px-3 py-1.5 text-sm"
            />
            {words.length > TOPIC_LIMITS.words.min && (
              <button
                type="button"
                onClick={() => setWords(words.filter((_, j) => j !== i))}
                className="rounded-md border px-2.5 text-xs text-muted-foreground hover:bg-muted"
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
