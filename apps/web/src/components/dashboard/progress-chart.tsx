'use client';

import { DASHBOARD_COPY } from '@/lib/progress/copy';
import type { DailyProgressEntry, ProgressDays } from '@/lib/progress/progress-api';

const shortDay = (isoDay: string) => {
  const [, month = '', date = ''] = isoDay.split('-');
  return `${date}/${month}`;
};

const formatMinutes = (minutes: number) => `${Math.round(minutes * 10) / 10}`;

/**
 * Pure SVG vertical bar chart of daily practice minutes with an accessible screen-reader data
 * table (FB-23). Uses no external charting dependency.
 */
export function ProgressChart({
  series,
  days,
}: {
  series: readonly DailyProgressEntry[];
  days: ProgressDays;
}) {
  return (
    <figure className="rounded-2xl border bg-card p-4">
      <figcaption id="progress-chart-title" className="mb-3 text-sm font-semibold">
        {DASHBOARD_COPY.chartHeading} ({days === 7 ? DASHBOARD_COPY.days7 : DASHBOARD_COPY.days30})
      </figcaption>
      <ProgressSvg series={series} days={days} />
      <ProgressDataTable series={series} />
    </figure>
  );
}

function ProgressSvg({
  series,
  days,
}: {
  series: readonly DailyProgressEntry[];
  days: ProgressDays;
}) {
  const maxMinutes = Math.max(10, ...series.map((item) => item.minutes));
  const width = 640;
  const height = 180;
  const padBottom = 26;
  const plotHeight = height - padBottom - 14;
  const step = series.length > 0 ? width / series.length : width;
  const barWidth = Math.max(6, Math.min(28, step * 0.62));
  const labelEvery = days === 30 ? 5 : 1;

  return (
    <svg
      role="img"
      aria-labelledby="progress-chart-title progress-chart-desc"
      viewBox={`0 0 ${width} ${height}`}
      className="h-44 w-full overflow-visible"
    >
      <desc id="progress-chart-desc">
        {`${DASHBOARD_COPY.chartHeading}, tối đa ${formatMinutes(maxMinutes)} ${DASHBOARD_COPY.minutesUnit}.`}
      </desc>
      <line
        x1={0}
        y1={height - padBottom}
        x2={width}
        y2={height - padBottom}
        stroke="currentColor"
        strokeOpacity={0.15}
      />
      {series.map((entry, index) => (
        <ProgressBar
          key={entry.day}
          entry={entry}
          x={index * step + (step - barWidth) / 2}
          barWidth={barWidth}
          maxMinutes={maxMinutes}
          plotHeight={plotHeight}
          height={height}
          padBottom={padBottom}
          showLabel={index % labelEvery === 0 || index === series.length - 1}
        />
      ))}
    </svg>
  );
}

function ProgressBar({
  entry,
  x,
  barWidth,
  maxMinutes,
  plotHeight,
  height,
  padBottom,
  showLabel,
}: {
  entry: DailyProgressEntry;
  x: number;
  barWidth: number;
  maxMinutes: number;
  plotHeight: number;
  height: number;
  padBottom: number;
  showLabel: boolean;
}) {
  const barHeight = entry.minutes > 0 ? Math.max(4, (entry.minutes / maxMinutes) * plotHeight) : 2;
  return (
    <g>
      <rect
        x={x}
        y={height - padBottom - barHeight}
        width={barWidth}
        height={barHeight}
        rx={3}
        className={entry.minutes > 0 ? 'grow-y fill-primary' : 'fill-muted'}
      >
        <title>
          {`${entry.day}: ${formatMinutes(entry.minutes)} ${DASHBOARD_COPY.minutesUnit}, ${entry.sessions} ${DASHBOARD_COPY.sessionsSublabel}`}
        </title>
      </rect>
      {showLabel && (
        <text
          x={x + barWidth / 2}
          y={height - 6}
          textAnchor="middle"
          className="fill-muted-foreground text-[10px]"
        >
          {shortDay(entry.day)}
        </text>
      )}
    </g>
  );
}

function ProgressDataTable({ series }: { series: readonly DailyProgressEntry[] }) {
  return (
    // A table ignores the 1 px width of `sr-only` and would make a phone page scroll sideways.
    <div className="sr-only">
      <table>
        <caption>{DASHBOARD_COPY.tableCaption}</caption>
        <thead>
          <tr>
            <th scope="col">{DASHBOARD_COPY.colDay}</th>
            <th scope="col">{DASHBOARD_COPY.colMinutes}</th>
            <th scope="col">{DASHBOARD_COPY.colSessions}</th>
            <th scope="col">{DASHBOARD_COPY.colWpm}</th>
            <th scope="col">{DASHBOARD_COPY.colPronunciation}</th>
          </tr>
        </thead>
        <tbody>
          {series.map((entry) => (
            <tr key={entry.day}>
              <th scope="row">{entry.day}</th>
              <td>{`${formatMinutes(entry.minutes)} ${DASHBOARD_COPY.minutesUnit}`}</td>
              <td>{entry.sessions}</td>
              <td>
                {entry.wpmAvg !== null
                  ? `${Math.round(entry.wpmAvg)} ${DASHBOARD_COPY.wpmUnit}`
                  : DASHBOARD_COPY.missingMetric}
              </td>
              <td>
                {entry.pronunciationAvg !== null
                  ? `${Math.round(entry.pronunciationAvg)}/100`
                  : DASHBOARD_COPY.missingMetric}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
