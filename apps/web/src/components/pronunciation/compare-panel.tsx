'use client';

import { AbPlayer } from '@/components/pronunciation/ab-player';
import { PitchChart } from '@/components/pronunciation/pitch-chart';
import { Waveform } from '@/components/pronunciation/waveform';
import type { AssessmentResult } from '@/lib/pronunciation/api';
import { COMPARE_TITLE, NO_MODEL_PITCH } from '@/lib/pronunciation/labels';

interface ComparePanelProps {
  result: AssessmentResult;
  ownUrl: string | null;
  ensureModel(): Promise<string | null>;
}

/**
 * T059 (FR-008..FR-010): the learner's waveform, the intonation chart against the model and the
 * model-me-model player. Without the model voice there is no chart and no player, only a notice.
 */
export function ComparePanel({ result, ownUrl, ensureModel }: ComparePanelProps) {
  if (result.quality === 'unusable') return null;
  const model = result.pitch.reference;
  return (
    <section aria-label={COMPARE_TITLE} className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{COMPARE_TITLE}</h2>
      {ownUrl && <Waveform url={ownUrl} />}
      {model ? (
        <>
          <PitchChart learner={result.pitch.learner} reference={model} />
          {ownUrl && <AbPlayer ownUrl={ownUrl} ensureModel={ensureModel} />}
        </>
      ) : (
        <p role="note" className="rounded-lg border border-dashed bg-card p-3 text-sm">
          {NO_MODEL_PITCH}
        </p>
      )}
    </section>
  );
}
