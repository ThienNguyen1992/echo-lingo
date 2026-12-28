import { ListenWord } from '@/components/pronunciation/word-popover';
import type { UnclearWord } from '@/lib/corrections/spoken-check';

/** Accuracy First: how the message just spoken sounded, under it like the correction cards. */
export function SpokenCheckCard({ words }: { words: readonly UnclearWord[] }) {
  if (words.length === 0) {
    return (
      <p role="status" className="text-xs text-muted-foreground">
        Phát âm: chưa thấy từ nào cần sửa.
      </p>
    );
  }
  return (
    <aside
      aria-label="Gợi ý phát âm"
      className="rise-in flex w-full max-w-[85%] flex-col gap-3 rounded-xl border bg-card p-3 text-sm shadow-sm"
    >
      <p className="font-medium">Từ cần phát âm rõ hơn</p>
      <ul className="flex flex-col gap-3">
        {words.map((word) => (
          <li key={word.index} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <strong lang="en">{word.text}</strong>
              {word.ipa && <span className="text-muted-foreground">/{word.ipa}/</span>}
              <ListenWord text={word.text} />
            </div>
            {word.tip && <p>{word.tip}</p>}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Máy có thể nghe nhầm. Hãy nghe mẫu rồi tự so lại.
      </p>
    </aside>
  );
}
