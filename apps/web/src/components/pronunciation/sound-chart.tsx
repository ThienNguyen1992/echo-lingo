'use client';

import type { PronunciationSoundStat } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';
import { X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

import { MouthAnimation } from '@/components/pronunciation/mouth-animation';
import { LEVEL_STYLE, LevelMark, SoundLegend } from '@/components/pronunciation/sound-level';
import { BUTTON } from '@/components/pronunciation/styles';
import { ListenWord } from '@/components/pronunciation/word-popover';
import { fetchCategories, fetchSounds } from '@/lib/pronunciation/api';
import type { PracticeCategory, Sound } from '@/lib/pronunciation/api';
import {
  BACK_TO_PRONUNCIATION,
  listenToWord,
  LOAD_FAILED,
  PRACTISE_SOUND,
  practiseWeakest,
  soundConfusion,
  SOUND_EXAMPLES,
  SOUND_HOW,
  SOUND_KINDS,
  SOUND_LEVELS,
  soundRight,
  SOUND_TRAP,
  soundGroupLink,
  soundTile,
  SOUNDS_INTRO,
  SOUNDS_TITLE,
} from '@/lib/pronunciation/labels';
import { soundLevel, weakestSounds } from '@/lib/pronunciation/sound-stats';
import { useSoundStats } from '@/lib/pronunciation/use-sound-stats';
import { cn } from '@/lib/utils';

const drillHref = (sounds: string[]) =>
  `/pronunciation/drill?sounds=${encodeURIComponent(sounds.join(','))}`;

/** The learner's own numbers for one sound. */
function History({ stat }: { stat: PronunciationSoundStat | undefined }) {
  if (!stat) return <p className="text-muted-foreground">{SOUND_LEVELS.unknown}</p>;
  return (
    <ul className="flex flex-col gap-1 rounded-lg bg-accent p-3">
      <li className="font-semibold">{soundRight(stat.correct, stat.total)}</li>
      {stat.confusions.map(({ heard, count }) => (
        <li key={heard}>{soundConfusion(heard, count)}</li>
      ))}
    </ul>
  );
}

function Examples({ words }: { words: string[] }) {
  return (
    <div lang="en" className="flex flex-wrap gap-2">
      {words.map((word) => (
        <ListenWord key={word} text={word} label={listenToWord(word)} />
      ))}
    </div>
  );
}

/** One sound: how to say it, the usual mistake, three words to hear. A native modal `<dialog>`. */
function SoundDialog({
  sound,
  group,
  stats,
  onClose,
}: {
  sound: Sound;
  group: PracticeCategory | undefined;
  /** Undefined while the sound map is not known. */
  stats: PronunciationSoundStat[] | undefined;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby="sound-dialog-title"
      onClose={onClose}
      onClick={(event) => event.target === dialog.current && dialog.current?.close()}
      className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border bg-card p-5 text-foreground shadow-lg backdrop:bg-black/40"
    >
      <div className="flex items-start justify-between gap-3">
        <h2 id="sound-dialog-title" className="text-2xl font-semibold">
          /{sound.symbol}/
        </h2>
        <button
          type="button"
          autoFocus
          aria-label="Đóng"
          onClick={() => dialog.current?.close()}
          className="rounded-lg p-1 hover:bg-accent"
        >
          <X className="size-5" aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex flex-col gap-3 text-sm">
        {stats && <History stat={stats.find((stat) => stat.phone === sound.symbol)} />}
        <MouthAnimation sounds={[sound.symbol]} label="Hình minh họa vị trí miệng và lưỡi:" />
        <h3 className="font-semibold">{SOUND_HOW}</h3>
        <p>{sound.howVi}</p>
        <h3 className="font-semibold">{SOUND_TRAP}</h3>
        <p>{sound.vnTrapVi}</p>
        <h3 className="font-semibold">{SOUND_EXAMPLES}</h3>
        <Examples words={sound.examples} />
        <div className="flex flex-wrap gap-2">
          <Link href={drillHref([sound.symbol])} className={`${BUTTON} w-fit`}>
            {PRACTISE_SOUND}
          </Link>
          {group && (
            <Link href={`/pronunciation/${group.id}`} className={`${BUTTON} w-fit`}>
              {soundGroupLink(group.nameVi)}
            </Link>
          )}
        </div>
      </div>
    </dialog>
  );
}

function Tiles({
  sounds,
  stats,
  onPick,
}: {
  sounds: Sound[];
  stats: PronunciationSoundStat[] | undefined;
  onPick: (sound: Sound) => void;
}) {
  return (
    <ul className="grid grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2">
      {sounds.map((sound) => {
        const level = soundLevel(stats?.find((stat) => stat.phone === sound.symbol));
        const name = soundTile(sound.symbol, sound.examples[0] ?? '');
        return (
          <li key={sound.id}>
            <button
              type="button"
              aria-label={stats ? `${name}. ${SOUND_LEVELS[level]}` : name}
              onClick={() => onPick(sound)}
              className={cn(
                'flex h-full w-full flex-col items-center gap-1 rounded-xl border py-3 shadow-sm transition hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary',
                stats ? LEVEL_STYLE[level] : 'bg-card hover:border-primary',
              )}
            >
              <span className="text-2xl font-semibold">{sound.symbol}</span>
              <span lang="en" className="text-xs text-muted-foreground">
                {sound.examples[0]}
              </span>
              {stats && <LevelMark level={level} />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Every sound the scoring engine knows, by kind, coloured by how the learner says it. */
export function SoundChart() {
  const sounds = useQuery({ queryKey: ['pronunciation', 'sounds'], queryFn: fetchSounds });
  // Only used to name the group to practise; the chart works without it.
  const categories = useQuery({
    queryKey: ['pronunciation', 'categories'],
    queryFn: fetchCategories,
  });
  const stats = useSoundStats();
  const weakest = weakestSounds(stats ?? []);
  const [picked, setPicked] = useState<Sound | null>(null);
  return (
    <section className="mx-auto flex w-full max-w-4xl flex-col gap-6 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/pronunciation" className="w-fit text-sm underline">
          {BACK_TO_PRONUNCIATION}
        </Link>
        <h1 className="text-3xl font-bold tracking-tight">{SOUNDS_TITLE}</h1>
        <p className="text-muted-foreground">{SOUNDS_INTRO}</p>
      </header>
      {weakest.length > 0 && (
        <Link
          href={drillHref(weakest)}
          className="w-fit rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground hover:opacity-90"
        >
          {practiseWeakest(weakest.length)}
        </Link>
      )}
      {stats && <SoundLegend />}
      {sounds.isError && (
        <p role="status" className="rounded-xl border bg-card p-4 text-sm">
          {LOAD_FAILED}
        </p>
      )}
      {sounds.isPending && (
        <p role="status" className="text-sm text-muted-foreground">
          Đang tải…
        </p>
      )}
      {sounds.data &&
        Object.entries(SOUND_KINDS).map(([kind, title]) => (
          <section key={kind} aria-label={title} className="flex flex-col gap-3">
            <h2 className="text-xl font-semibold">{title}</h2>
            <Tiles
              sounds={sounds.data.filter((sound) => sound.kind === kind)}
              stats={stats}
              onPick={setPicked}
            />
          </section>
        ))}
      {picked && (
        <SoundDialog
          key={picked.id}
          sound={picked}
          group={categories.data?.find((category) => category.id === picked.groupId)}
          stats={stats}
          onClose={() => setPicked(null)}
        />
      )}
    </section>
  );
}
