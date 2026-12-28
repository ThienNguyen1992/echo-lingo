import Image from 'next/image';
import Link from 'next/link';

import { MouthAnimation } from '@/components/pronunciation/mouth-animation';
import type { Hint, PracticeCategory } from '@/lib/pronunciation/api';
import { illustrationOf } from '@/lib/pronunciation/illustrations';
import { splitEmphasis } from '@/lib/pronunciation/labels';
import { GROUP_SOUNDS } from '@/lib/pronunciation/mouth';

interface TipCardProps {
  hint: Hint;
  category: PracticeCategory;
  /** The sentence's words, to name the ones the hint is about. */
  words: string[];
}

/**
 * T050 (FR-003, FR-007): what to fix for one detected problem group: its name, the sounds that
 * were off in this attempt, how to make the sound, where the mouth should be, a drawing and a
 * link to the group's own practice.
 */
export function TipCard({ hint, category, words }: TipCardProps) {
  const drawing = illustrationOf(category.illustration);
  const sounds = GROUP_SOUNDS[category.id];
  const named = hint.wordIndexes.map((index) => words[index]).filter(Boolean);
  return (
    <li className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:flex-row">
      {sounds ? (
        <MouthAnimation sounds={sounds} label="Hình minh họa vị trí miệng và lưỡi:" />
      ) : (
        drawing && (
          <Image
            src={drawing}
            alt={`Hình minh họa vị trí miệng và lưỡi: ${category.nameVi}`}
            className="h-auto w-full max-w-48 shrink-0 self-center rounded-lg"
          />
        )
      )}
      <div className="flex flex-col gap-2 text-sm">
        <h3 className="text-base font-semibold">{hint.titleVi}</h3>
        {named.length > 0 && <p className="text-muted-foreground">Cần chú ý: {named.join(', ')}</p>}
        <p>
          {splitEmphasis(hint.messageVi).map((piece, index) =>
            piece.em ? <em key={index}>{piece.text}</em> : piece.text,
          )}
        </p>
        <p>{category.tipVi}</p>
        <p className="text-muted-foreground">
          <strong className="font-medium text-foreground">Khẩu hình:</strong> {category.mouthVi}
        </p>
        <Link
          href={`/pronunciation/${category.id}`}
          className="w-fit font-medium text-brand-ink underline"
        >
          Luyện nhóm “{category.nameVi}”
        </Link>
      </div>
    </li>
  );
}
