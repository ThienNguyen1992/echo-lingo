'use client';

import { RotateCcw } from 'lucide-react';
import { useState } from 'react';

import { MOUTH_SECONDS, mouthPlan, ROOF_PATH } from '@/lib/pronunciation/mouth';
import type { MouthPlan, MouthShape } from '@/lib/pronunciation/mouth';
import { cn } from '@/lib/utils';

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** What the drawing shows, in words: the picture is never the only way to know it. */
function facts({ voiced, nasal, stop }: MouthPlan): string[] {
  return [
    voiced ? 'Rung dây thanh' : 'Không rung dây thanh',
    nasal ? 'Hơi ra đường mũi' : stop ? 'Chặn hơi rồi bật ra' : 'Hơi ra đường miệng',
  ];
}

/**
 * The mouth from the side, saying one sound: the tongue, jaw and lips move, the blue line is the air
 * and the yellow waves are the voice. It plays twice when shown and stops by itself; with "reduce motion"
 * it stays still until the learner presses the button. More than one sound can be compared by tabs.
 */
export function MouthAnimation({ sounds, label }: { sounds: readonly string[]; label: string }) {
  const [symbol, setSymbol] = useState(sounds[0] ?? '');
  /** Raised to play again; 0 is the still picture. */
  const [play, setPlay] = useState(() => (reducedMotion() ? 0 : 1));
  const plan = mouthPlan(symbol);
  if (!plan) return null;
  return (
    <div className="flex w-full max-w-60 shrink-0 flex-col gap-2 self-center">
      {sounds.length > 1 && (
        <div role="group" aria-label="Chọn âm để xem khẩu hình" className="flex flex-wrap gap-1">
          {sounds.map((sound) => (
            <button
              key={sound}
              type="button"
              aria-pressed={sound === symbol}
              onClick={() => {
                setSymbol(sound);
                setPlay((count) => (reducedMotion() ? 0 : count + 1));
              }}
              className={cn(
                'min-w-9 rounded-lg border px-2 py-1 text-sm font-semibold transition-colors',
                sound === symbol
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'bg-card hover:bg-accent',
              )}
            >
              /{sound}/
            </button>
          ))}
        </div>
      )}
      <div className="relative overflow-hidden rounded-xl border bg-[#fff8ee]">
        <MouthSvg
          key={`${symbol}-${play}`}
          plan={plan}
          moving={play > 0}
          label={`${label} /${symbol}/`}
        />
        <button
          type="button"
          onClick={() => setPlay((count) => count + 1)}
          className="absolute bottom-2 right-2 flex items-center gap-1 rounded-full border bg-card px-2.5 py-1 text-xs font-medium shadow-sm hover:bg-accent"
        >
          <RotateCcw className="size-3" aria-hidden />
          Xem lại
        </button>
      </div>
      <div className="flex flex-wrap gap-1 text-xs text-muted-foreground">
        {facts(plan).map((fact) => (
          <p key={fact} className="rounded-full border bg-card px-2 py-0.5">
            {fact}
          </p>
        ))}
      </div>
    </div>
  );
}

const EASE = '0.4 0 0.2 1';

/** One moving line of the drawing. SMIL, because Safari cannot animate `d` with CSS. */
function Part({
  plan,
  part,
  moving,
  className,
  ...rest
}: { plan: MouthPlan; part: keyof MouthShape; moving: boolean } & React.SVGProps<SVGPathElement>) {
  return (
    <path d={plan.still[part]} className={className} {...rest}>
      {moving && (
        <animate
          attributeName="d"
          dur={`${MOUTH_SECONDS}s`}
          calcMode="spline"
          keySplines={plan.frames
            .slice(1)
            .map(() => EASE)
            .join(';')}
          keyTimes={plan.frames.map(({ at }) => at).join(';')}
          values={plan.frames.map(({ shape }) => shape[part]).join(';')}
        />
      )}
    </path>
  );
}

/** Shows its content only while the air flows. */
function WhileAir({
  plan,
  moving,
  children,
}: {
  plan: MouthPlan;
  moving: boolean;
  children: React.ReactNode;
}) {
  return (
    // The still picture of a stopped sound is the moment the air is held back.
    <g opacity={plan.stop ? 0 : 1}>
      {moving && (
        <animate
          attributeName="opacity"
          dur={`${MOUTH_SECONDS}s`}
          keyTimes={plan.frames.map(({ at }) => at).join(';')}
          values={plan.frames.map(({ air }) => (air ? 1 : 0)).join(';')}
        />
      )}
      {children}
    </g>
  );
}

export function MouthSvg({
  plan,
  moving,
  label,
  className,
}: {
  plan: MouthPlan;
  moving: boolean;
  label?: string;
  className?: string;
}) {
  const line = 'fill-none stroke-[#6b4f2a]';
  return (
    <svg
      viewBox="0 0 250 236"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={className}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <Part plan={plan} part="skin" moving={moving} className="fill-[#f8d3ae]" />
      <path
        className="fill-[#c98877]"
        d="M44 88C80 68 130 50 176 58C200 62 214 76 230 100L230 86L172 80L124 74L86 92Z"
      />
      <Part plan={plan} part="cavity" moving={moving} className="fill-[#7a3030]" />
      {/* Nose, roof of the mouth, throat. */}
      <path
        className={line}
        strokeWidth="3"
        d="M66 18C58 40 40 58 26 78C22 86 30 92 42 92C44 97 44 101 46 105"
      />
      <path className={line} strokeWidth="3" d="M231 78L231 238" />
      <path className={line} strokeWidth="4" d={ROOF_PATH} />
      <path
        className="fill-white stroke-[#6b4f2a]"
        strokeWidth="2"
        d="M63 98L73 98L72 121L65 121Z"
      />
      <Part
        plan={plan}
        part="velum"
        moving={moving}
        className="fill-none stroke-[#c98877]"
        strokeWidth="6"
      />
      <Part
        plan={plan}
        part="tongue"
        moving={moving}
        className="fill-[#f08a8a] stroke-[#b04a4a]"
        strokeWidth="2.5"
      />
      <Part
        plan={plan}
        part="lowerTeeth"
        moving={moving}
        className="fill-white stroke-[#6b4f2a]"
        strokeWidth="2"
      />
      <Part plan={plan} part="jaw" moving={moving} className={line} strokeWidth="3" />
      <Part
        plan={plan}
        part="upperLip"
        moving={moving}
        className="fill-[#e0685f] stroke-[#a8443c]"
        strokeWidth="2"
      />
      <Part
        plan={plan}
        part="lowerLip"
        moving={moving}
        className="fill-[#e0685f] stroke-[#a8443c]"
        strokeWidth="2"
      />
      <WhileAir plan={plan} moving={moving}>
        <Part
          plan={plan}
          part="air"
          moving={moving}
          className={cn('fill-none stroke-sky-400', moving && 'mouth-air')}
          strokeWidth="4"
          strokeDasharray="9 8"
        />
        {plan.voiced && (
          <g
            className={cn('fill-none stroke-[#ffd166]', moving && 'mouth-voice')}
            strokeWidth="2.5"
          >
            <path d="M200 208q4 -5 8 0t8 0t8 0" />
            <path d="M200 217q4 -5 8 0t8 0t8 0" />
            <path d="M200 226q4 -5 8 0t8 0t8 0" />
          </g>
        )}
      </WhileAir>
    </svg>
  );
}
