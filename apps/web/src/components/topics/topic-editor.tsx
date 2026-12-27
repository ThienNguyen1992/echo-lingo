'use client';

import { TOPIC_LIMITS, topicLevelOf } from '@echo-lingo/contracts';
import type { DocumentNote, Topic, TopicDraft, TopicLevel } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState } from 'react';

import { DraftForm } from '@/components/topics/topic-draft-form';
import { RequestForm } from '@/components/topics/topic-request-form';
import { useAuth } from '@/lib/auth/auth-provider';
import { mapDraftError } from '@/lib/topics/draft-failure';
import type { DraftFailure } from '@/lib/topics/draft-failure';
import {
  createTopicDraft,
  createTopicDraftFromDocument,
  fetchTopic,
  withoutDocumentNote,
} from '@/lib/topics/topic-api';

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

/** T058 & T063: create an own topic, edit an existing own topic (?edit=), or copy from library (?from=). */
export function TopicEditor({ editId, fromId }: { editId?: string; fromId?: string }) {
  const mode: EditorMode = editId ? 'edit' : fromId ? 'copy' : 'create';
  const copy = HEADER_COPY[mode];
  const targetId = editId ?? fromId;

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-6 py-10">
      <Link
        href="/topics"
        className="w-fit text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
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
        <Link href="/topics" className="w-fit text-sm underline underline-offset-4">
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
