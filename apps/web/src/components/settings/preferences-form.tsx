'use client';

import { Me, UpdateProfileRequest } from '@echo-lingo/contracts';
import type { LearningGoal, SpeechRate } from '@echo-lingo/contracts';
import { useState } from 'react';

import { FormField } from '@/components/auth/form-field';
import { GoalChoice, LevelChoice, card } from '@/components/onboarding/choices';
import { type Notice, SaveRow } from '@/components/settings/save-row';
import { VoicePicker } from '@/components/settings/voice-picker';
import { ApiError, apiPatch } from '@/lib/api-client';
import { authErrorMessage } from '@/lib/auth/messages';
import { sessionUpdated } from '@/lib/auth-store';
import { fieldErrors, SPEED_COPY } from '@/lib/settings-copy';

type Draft = Pick<
  Me['profile'],
  'displayName' | 'cefrLevel' | 'goals' | 'preferredVoice' | 'speechRate' | 'saveRecordings'
>;

const draftOf = ({ profile }: Me): Draft => ({
  displayName: profile.displayName,
  cefrLevel: profile.cefrLevel,
  goals: profile.goals,
  preferredVoice: profile.preferredVoice,
  speechRate: profile.speechRate,
  saveRecordings: profile.saveRecordings,
});

/** Only the fields that differ from the saved profile are sent. */
function changesOf(draft: Draft, saved: Draft): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(draft).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(saved[key as keyof Draft]),
    ),
  );
}

function issuesOf(error: unknown): { path: string }[] | null {
  if (!(error instanceof ApiError) || error.body?.code !== 'VALIDATION_FAILED') return null;
  return (error.body.details as { issues?: { path: string }[] } | undefined)?.issues ?? [];
}

/** Draft of the form, client + server validation, and saving (T053). */
function usePreferences(me: Me) {
  const [draft, setDraft] = useState<Draft>(() => draftOf(me));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const update = (changes: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setNotice(null);
  };
  const toggleGoal = (goal: LearningGoal) =>
    update({
      goals: draft.goals.includes(goal)
        ? draft.goals.filter((g) => g !== goal)
        : [...draft.goals, goal],
    });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    const checked = UpdateProfileRequest.safeParse(changesOf(draft, draftOf(me)));
    if (!checked.success) {
      setErrors(fieldErrors(checked.error.issues.map((i) => ({ path: i.path.join('.') }))));
      setNotice({ ok: false, text: 'Chưa lưu được. Hãy xem lại các ô đang báo lỗi.' });
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      sessionUpdated({ user: await apiPatch('/api/users/me', checked.data, Me) });
      setNotice({ ok: true, text: 'Đã lưu.' });
    } catch (error) {
      const issues = issuesOf(error);
      if (issues) setErrors(fieldErrors(issues));
      setNotice({
        ok: false,
        text: issues ? 'Chưa lưu được. Hãy xem lại các ô đang báo lỗi.' : authErrorMessage(error),
      });
    }
    setSaving(false);
  }

  return { draft, errors, saving, notice, setNotice, update, toggleGoal, submit };
}

/**
 * T053 (FR-012, FR-019): name, level, goals, AI voice, speed and the recordings choice. Invalid
 * values are shown per field and nothing is saved; the saved profile is updated everywhere.
 */
export function PreferencesForm({ me }: { me: Me }) {
  const form = usePreferences(me);
  const { draft, errors, update, toggleGoal, submit } = form;

  return (
    <form onSubmit={(e) => void submit(e)} noValidate className="flex flex-col gap-8">
      <FormField
        label="Tên hiển thị"
        name="displayName"
        value={draft.displayName}
        onChange={(e) => update({ displayName: e.target.value })}
        error={errors.displayName}
      />
      <LevelChoice
        title="Trình độ (CEFR)"
        value={draft.cefrLevel}
        onChange={(cefrLevel) => update({ cefrLevel })}
      />
      <GoalChoice
        title="Mục tiêu học (ít nhất một)"
        value={draft.goals}
        onToggle={toggleGoal}
        error={errors.goals}
      />
      <VoicePicker
        value={draft.preferredVoice}
        onChange={(preferredVoice) => update({ preferredVoice })}
      />
      <SpeedChoice value={draft.speechRate} onChange={(speechRate) => update({ speechRate })} />
      <RecordingsToggle
        value={draft.saveRecordings}
        onChange={(saveRecordings) => update({ saveRecordings })}
      />
      <SaveRow
        saving={form.saving}
        label="Lưu thay đổi"
        notice={form.notice}
        setNotice={form.setNotice}
        primary
      />
    </form>
  );
}

function SpeedChoice({
  value,
  onChange,
}: {
  value: SpeechRate;
  onChange: (speed: SpeechRate) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 font-medium">Tốc độ nói của AI</legend>
      <div className="grid gap-3 sm:grid-cols-2">
        {(Object.keys(SPEED_COPY) as SpeechRate[]).map((speed) => (
          <label key={speed} className={`${card} items-center`}>
            <input
              type="radio"
              name="speechRate"
              value={speed}
              checked={value === speed}
              onChange={() => onChange(speed)}
            />
            <span>{SPEED_COPY[speed]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/** FR-013: on by default; recordings expire after 30 days. */
function RecordingsToggle({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 font-medium">Bản ghi giọng nói</legend>
      <label className={`${card} items-start`}>
        <input
          type="checkbox"
          name="saveRecordings"
          checked={value}
          onChange={(e) => onChange(e.target.checked)}
          className="mt-1"
        />
        <span className="flex flex-col gap-1">
          <span>Lưu bản ghi giọng nói của tôi để nghe lại</span>
          <span className="text-sm text-muted-foreground">
            Bản ghi được giữ 30 ngày rồi tự xoá. Tắt đi thì các buổi luyện nói sau sẽ không lưu bản
            ghi mới.
          </span>
        </span>
      </label>
    </fieldset>
  );
}
