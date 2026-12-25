'use client';

import { TOPIC_LEVELS } from '@echo-lingo/contracts';
import type { TopicLevel } from '@echo-lingo/contracts';

import { TopicDocumentPicker } from '@/components/topics/topic-document-picker';
import type { DraftFailure } from '@/lib/topics/draft-failure';

/** The first step of an own topic: the idea, the level and an optional document. */
export function RequestForm({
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
