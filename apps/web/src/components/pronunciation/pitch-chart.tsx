'use client';

import { CartesianGrid, Line, LineChart, ResponsiveContainer, XAxis, YAxis } from 'recharts';

import { PITCH_AXIS_NOTE } from '@/lib/pronunciation/labels';
import type { PitchPoint } from '@/lib/pronunciation/pitch-summary';
import {
  isMeasurable,
  NOT_MEASURABLE,
  summarize,
  toSemitones,
} from '@/lib/pronunciation/pitch-summary';

const LEARNER = { name: 'Bạn', color: '#c2410c', dash: undefined };
const MODEL = { name: 'Bản mẫu', color: '#1d4ed8', dash: '6 4' };

function Legend() {
  return (
    <ul aria-label="Chú giải biểu đồ" className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
      {[LEARNER, MODEL].map((series) => (
        <li key={series.name} className="flex items-center gap-2">
          <svg width="28" height="8" aria-hidden>
            <line
              x1="0"
              y1="4"
              x2="28"
              y2="4"
              stroke={series.color}
              strokeWidth="3"
              strokeDasharray={series.dash}
            />
          </svg>
          {series.name}
        </li>
      ))}
    </ul>
  );
}

interface PitchChartProps {
  learner: PitchPoint[];
  /** The model's line; the chart is only drawn when both lines can be compared. */
  reference: PitchPoint[];
}

/**
 * T058 (FR-008, FR-009): the learner's and the model's intonation on one time axis (0 = start of
 * the voiced part, 1 = its end). Gaps are real gaps. The picture is hidden from screen readers
 * and the sentence under it says the same in words.
 */
export function PitchChart({ learner, reference }: PitchChartProps) {
  if (!isMeasurable(learner)) {
    return (
      <p role="note" className="rounded-lg border border-dashed bg-card p-3 text-sm">
        {NOT_MEASURABLE}
      </p>
    );
  }
  return (
    <figure className="flex flex-col gap-2">
      <div aria-hidden className="h-56 w-full rounded-lg border bg-card p-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart margin={{ top: 8, right: 12, bottom: 8, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" />
            <XAxis
              type="number"
              dataKey="t"
              domain={[0, 1]}
              ticks={[0, 0.5, 1]}
              padding={{ left: 28, right: 28 }}
              tickFormatter={(t: number) => (t === 0 ? 'Đầu câu' : t === 1 ? 'Cuối câu' : '')}
            />
            <YAxis type="number" dataKey="st" width={44} unit=" st" />
            <Line
              data={toSemitones(reference)}
              dataKey="st"
              name={MODEL.name}
              stroke={MODEL.color}
              strokeWidth={3}
              strokeDasharray={MODEL.dash}
              dot={false}
              activeDot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
            <Line
              data={toSemitones(learner)}
              dataKey="st"
              name={LEARNER.name}
              stroke={LEARNER.color}
              strokeWidth={3}
              dot={false}
              activeDot={false}
              connectNulls={false}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend />
      <figcaption className="flex flex-col gap-1 text-sm">
        <span>{summarize(learner, reference)}</span>
        <span className="text-xs text-muted-foreground">{PITCH_AXIS_NOTE}</span>
      </figcaption>
    </figure>
  );
}
