'use client';

import { TOPIC_CATEGORIES, TOPIC_LEVELS, TOPIC_LIMITS, topicLevelOf } from '@echo-lingo/contracts';
import type {
  CreateTopicRequest,
  DocumentNote,
  Topic,
  TopicDraft,
  TopicLevel,
} from '@echo-lingo/contracts';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import { TopicDocumentPicker } from '@/components/topics/topic-document-picker';
import { ApiError } from '@/lib/api-client';
import { useAuth } from '@/lib/auth/auth-provider';
import { PARTNER_NAME } from '@/lib/conversation/messages';
import { documentErrorText } from '@/lib/topics/document';
import { validateDraft } from '@/lib/topics/draft-validation';
import type { DraftErrors } from '@/lib/topics/draft-validation';
import { limitReachedText, refusalText } from '@/lib/topics/refusal-text';
import {
  createTopic,
  createTopicDraft,
  createTopicDraftFromDocument,
  fetchTopic,
  startTopic,
  updateTopic,
  withoutDocumentNote,
} from '@/lib/topics/topic-api';
import { CATEGORY_LABEL, documentNoteLabel, topicErrorText } from '@/lib/topics/topic-copy';

interface DraftFailure {
  message: string;
  retryable: boolean;
}

/** The topic was saved but the conversation could not open; Start can be pressed again. */
class StartFailure extends Error {
  constructor() {
    super('start failed');
  }
}

const START_FAILED_TEXT =
  'Chưa mở được cuộc trò chuyện. Chủ đề đã được lưu, bạn bấm Bắt đầu lại nhé.';

const RETRYABLE_CODES = new Set(['LLM_UNAVAILABLE', 'LLM_RATE_LIMITED']);

function mapCodeToMessage(code: string, details: Record<string, unknown>): string {
  if (code === 'TOPIC_REJECTED') {
    return refusalText(typeof details.reason === 'string' ? details.reason : '');
  }
  if (code === 'TOPIC_LIMIT_REACHED') {
    return limitReachedText(typeof details.retryAfterSec === 'number' ? details.retryAfterSec : 60);
  }
  return documentErrorText(code) ?? topicErrorText(code);
}

function mapDraftError(failure: unknown): DraftFailure {
  if (!(failure instanceof ApiError)) {
    return { message: topicErrorText('UPSTREAM_UNAVAILABLE'), retryable: true };
  }
  const code = failure.body?.code ?? 'UPSTREAM_UNAVAILABLE';
  const details = (failure.body?.details ?? {}) as Record<string, unknown>;
  return {
    message: mapCodeToMessage(code, details),
    retryable: RETRYABLE_CODES.has(code),
  };
}

type EditorMode = 'create' | 'edit' | 'copy';

const HEADER_COPY: Record<EditorMode, { title: string; subtitle: string }> = {
  create: {
    title: 'Tạo chủ đề của riêng bạn',
    subtitle:
      'Nhập tình huống bạn muốn luyện (bằng tiếng Việt hoặc tiếng Anh), xem lại rồi bắt đầu nói.',
  },
  edit: {
    title: 'Sửa chủ đề',
    subtitle: 'Chỉnh sửa tình huống hoặc từ mục tiêu rồi lưu và bắt đầu trò chuyện.',
  },
  copy: {
    title: 'Tạo bản của tôi',
    subtitle: 'Tùy chỉnh từ chủ đề thư viện thành bản riêng của bạn rồi bắt đầu nói.',
  },
};

function topicToDraft(topic: Topic): TopicDraft {
  return {
    title: topic.title,
    summaryVi: topic.summaryVi,
    category: topic.category,
    level: topic.level,
    ...(topic.request ? { request: topic.request } : {}),
    scenario: {
      partnerRole: topic.scenario.partnerRole,
      learnerRole: topic.scenario.learnerRole,
      setting: topic.scenario.setting,
      goals: [...topic.scenario.goals],
    },
    targetWords: topic.targetWords.map((w) => ({
      text: w.text,
      forms: [...w.forms],
    })),
  };
}

function normalizeDraft(draft: TopicDraft): TopicDraft {
  const clean = withoutDocumentNote(draft);
  return {
    ...clean,
    targetWords: clean.targetWords.map((w) => ({
      text: w.text.trim().toLowerCase(),
      forms: w.forms.map((f) => f.trim().toLowerCase()).filter(Boolean),
    })),
  };
}

async function requestDraft({
  request,
  level,
  file,
}: {
  request: string;
  level: TopicLevel;
  file: File | null;
}): Promise<{ draft: TopicDraft; note: DocumentNote | null }> {
  if (!file) {
    return { draft: await createTopicDraft({ request, level }), note: null };
  }
  const created = await createTopicDraftFromDocument({ request, level, file });
  return { draft: withoutDocumentNote(created), note: created.document };
}

function DocumentNoteBanner({ note }: { note: DocumentNote | null }) {
  if (!note) return null;
  return (
    <p className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
      {documentNoteLabel(note)}
    </p>
  );
}

async function persistTopic({
  normalized,
  editId,
  copiedFrom,
  queryClient,
}: {
  normalized: TopicDraft;
  editId?: string;
  copiedFrom?: string;
  queryClient: ReturnType<typeof useQueryClient>;
}): Promise<Topic> {
  if (editId) {
    const updated = await updateTopic(editId, normalized);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['topics', 'mine'] }),
      queryClient.invalidateQueries({ queryKey: ['topic', editId] }),
    ]);
    return updated;
  }
  const body: CreateTopicRequest = copiedFrom ? { ...normalized, copiedFrom } : normalized;
  const created = await createTopic(body);
  await queryClient.invalidateQueries({ queryKey: ['topics', 'mine'] });
  return created;
}

/** T058 & T063: create an own topic, edit an existing own topic (?edit=), or copy from library (?from=). */
export function TopicEditor({ editId, fromId }: { editId?: string; fromId?: string }) {
  const mode: EditorMode = editId ? 'edit' : fromId ? 'copy' : 'create';
  const copy = HEADER_COPY[mode];
  const targetId = editId ?? fromId;

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <Link href="/topics" className="w-fit text-sm text-muted-foreground underline">
        ← Tất cả chủ đề
      </Link>
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl font-bold tracking-tight">{copy.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
      </header>
      {targetId ? (
        <PrefilledEditor targetId={targetId} mode={mode === 'edit' ? 'edit' : 'copy'} />
      ) : (
        <CreateEditor />
      )}
    </section>
  );
}

function validateRequestText(trimmed: string): DraftFailure | null {
  if (trimmed.length >= TOPIC_LIMITS.request.min && trimmed.length <= TOPIC_LIMITS.request.max) {
    return null;
  }
  return {
    message: `Mô tả chủ đề cần từ ${TOPIC_LIMITS.request.min} đến ${TOPIC_LIMITS.request.max} ký tự.`,
    retryable: false,
  };
}

function useTopicDraftCreator(defaultLevel: TopicLevel) {
  const [request, setRequest] = useState('');
  const [level, setLevel] = useState<TopicLevel>(defaultLevel);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [draft, setDraft] = useState<TopicDraft | null>(null);
  const [documentNote, setDocumentNote] = useState<DocumentNote | null>(null);
  const [generating, setGenerating] = useState(false);
  const [failure, setFailure] = useState<DraftFailure | null>(null);

  const generate = async () => {
    const trimmed = request.trim();
    const invalid = validateRequestText(trimmed);
    if (invalid) return setFailure(invalid);
    setGenerating(true);
    setFailure(null);
    setFileError(null);
    try {
      const result = await requestDraft({ request: trimmed, level, file });
      setDocumentNote(result.note);
      setDraft(result.draft);
    } catch (err) {
      setFailure(mapDraftError(err));
    } finally {
      setGenerating(false);
    }
  };

  return {
    request,
    setRequest,
    level,
    setLevel,
    file,
    fileError,
    draft,
    setDraft,
    documentNote,
    generating,
    failure,
    generate,
    pickFile: (picked: File | null) => {
      setFile(picked);
      setFileError(null);
      setFailure(null);
    },
    rejectFile: (msg: string) => {
      setFile(null);
      setFileError(msg);
      setFailure(null);
    },
  };
}

function CreateEditor() {
  const { user } = useAuth();
  const s = useTopicDraftCreator(topicLevelOf(user?.profile.cefrLevel ?? 'B1'));

  if (s.draft) {
    return (
      <DraftForm
        draft={s.draft}
        documentNote={s.documentNote}
        onChange={s.setDraft}
        onBack={() => s.setDraft(null)}
      />
    );
  }
  return (
    <RequestForm
      request={s.request}
      level={s.level}
      file={s.file}
      fileError={s.fileError}
      generating={s.generating}
      failure={s.failure}
      onRequest={s.setRequest}
      onLevel={s.setLevel}
      onPickFile={s.pickFile}
      onFileReject={s.rejectFile}
      onSubmit={() => void s.generate()}
    />
  );
}

function PrefilledEditor({ targetId, mode }: { targetId: string; mode: 'edit' | 'copy' }) {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['topic', targetId],
    queryFn: () => fetchTopic(targetId),
  });

  if (isLoading) {
    return <p className="text-sm text-muted-foreground">Đang tải chủ đề…</p>;
  }
  if (isError || !data || (mode === 'edit' && data.kind !== 'own')) {
    return (
      <div className="flex flex-col gap-3 rounded-lg border bg-card p-5">
        <p className="text-sm text-destructive">Không tìm thấy chủ đề này.</p>
        <Link href="/topics" className="w-fit text-sm underline">
          Quay lại danh sách chủ đề
        </Link>
      </div>
    );
  }
  return (
    <LoadedDraftForm
      key={data.id}
      initialDraft={topicToDraft(data)}
      editId={mode === 'edit' ? data.id : undefined}
      copiedFrom={mode === 'copy' ? data.id : undefined}
      submitLabel={mode === 'edit' ? 'Lưu và bắt đầu' : 'Bắt đầu'}
    />
  );
}

function LoadedDraftForm({
  initialDraft,
  editId,
  copiedFrom,
  submitLabel,
}: {
  initialDraft: TopicDraft;
  editId?: string;
  copiedFrom?: string;
  submitLabel: string;
}) {
  const [draft, setDraft] = useState<TopicDraft>(initialDraft);
  return (
    <DraftForm
      draft={draft}
      onChange={setDraft}
      editId={editId}
      copiedFrom={copiedFrom}
      submitLabel={submitLabel}
    />
  );
}

function RequestForm({
  request,
  level,
  file,
  fileError,
  generating,
  failure,
  onRequest,
  onLevel,
  onPickFile,
  onFileReject,
  onSubmit,
}: {
  request: string;
  level: TopicLevel;
  file: File | null;
  fileError: string | null;
  generating: boolean;
  failure: DraftFailure | null;
  onRequest: (v: string) => void;
  onLevel: (v: TopicLevel) => void;
  onPickFile: (file: File | null) => void;
  onFileReject: (msg: string) => void;
  onSubmit: () => void;
}) {
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border bg-card p-5"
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
          className="rounded-lg border bg-card px-3 py-2 text-sm"
        />
      </div>
      <TopicDocumentPicker
        file={file}
        disabled={generating}
        error={fileError}
        onPick={onPickFile}
        onReject={onFileReject}
      />
      <div className="flex flex-col gap-1.5 sm:w-44">
        <label htmlFor="topic-level" className="text-sm font-medium">
          Trình độ
        </label>
        <select
          id="topic-level"
          value={level}
          onChange={(e) => onLevel(e.target.value as TopicLevel)}
          className="rounded-lg border bg-card px-3 py-2 text-sm"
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
        className="w-fit rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
      >
        {generating ? 'Đang tạo bản nháp…' : 'Tạo bản nháp'}
      </button>
    </form>
  );
}

function DraftForm({
  draft,
  documentNote = null,
  onChange,
  onBack,
  editId,
  copiedFrom,
  submitLabel = 'Bắt đầu',
}: {
  draft: TopicDraft;
  documentNote?: DocumentNote | null;
  onChange: (next: TopicDraft) => void;
  onBack?: () => void;
  editId?: string;
  copiedFrom?: string;
  submitLabel?: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [errors, setErrors] = useState<DraftErrors>({});
  const [saving, setSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  // The topic already saved for this exact content, so retrying a failed start never saves twice.
  const saved = useRef<{ key: string; topic: Topic } | null>(null);

  const start = async () => {
    const nextErrors = validateDraft(draft);
    setErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setSaving(true);
    try {
      const normalized = normalizeDraft(draft);
      const key = JSON.stringify(normalized);
      if (saved.current?.key !== key) {
        saved.current = {
          key,
          topic: await persistTopic({ normalized, editId, copiedFrom, queryClient }),
        };
      }
      const session = await startTopic(saved.current.topic).catch(() => {
        throw new StartFailure();
      });
      router.push(`/talk/${session.id}`);
    } catch (err) {
      setSubmitError(err instanceof StartFailure ? START_FAILED_TEXT : mapDraftError(err).message);
      setSaving(false);
    }
  };

  return (
    <form
      className="flex flex-col gap-5 rounded-lg border bg-card p-5"
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
    >
      <DocumentNoteBanner note={documentNote} />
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
          className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground disabled:opacity-50"
        >
          {saving ? 'Đang bắt đầu…' : submitLabel}
        </button>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            disabled={saving}
            className="rounded-lg border bg-card px-4 py-2 text-sm hover:bg-accent disabled:opacity-50"
          >
            Đổi ý tưởng khác
          </button>
        )}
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
