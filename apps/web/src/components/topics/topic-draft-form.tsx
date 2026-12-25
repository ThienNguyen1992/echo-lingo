'use client';

import type { CreateTopicRequest, DocumentNote, Topic, TopicDraft } from '@echo-lingo/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';

import {
  BasicFields,
  GoalsField,
  ScenarioFields,
  WordsField,
} from '@/components/topics/topic-draft-fields';
import { mapDraftError } from '@/lib/topics/draft-failure';
import { validateDraft } from '@/lib/topics/draft-validation';
import type { DraftErrors } from '@/lib/topics/draft-validation';
import { createTopic, startTopic, updateTopic, withoutDocumentNote } from '@/lib/topics/topic-api';
import { documentNoteLabel } from '@/lib/topics/topic-copy';

/** The topic was saved but the conversation could not open; Start can be pressed again. */
class StartFailure extends Error {
  constructor() {
    super('start failed');
  }
}

const START_FAILED_TEXT =
  'Chưa mở được cuộc trò chuyện. Chủ đề đã được lưu, bạn bấm Bắt đầu lại nhé.';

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

/** The draft the learner checks and changes; Start saves it once and opens the conversation. */
export function DraftForm({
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
