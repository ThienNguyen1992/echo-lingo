import type { Correction } from '@echo-lingo/contracts';

const dateFormat = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short' });

/** Feature 016 (FR-020): the learner's own earlier sentence with the same problem, as it was saved. */
export function EarlierMistake({ earlier }: { earlier: Correction['earlier'] }) {
  if (!earlier) return null;
  return (
    <div data-testid="earlier-mistake" className="mt-3 rounded-lg bg-muted p-2">
      <p className="font-medium">
        Lỗi này bạn từng mắc{' '}
        <time dateTime={earlier.at} className="font-normal text-muted-foreground">
          (ngày {dateFormat.format(new Date(earlier.at))})
        </time>
      </p>
      <p className="mt-1 break-words">
        <span className="text-muted-foreground">Bạn đã nói: </span>
        <span lang="en">{earlier.said}</span>
      </p>
      <p className="break-words">
        <span className="text-muted-foreground">Câu đúng: </span>
        <span lang="en">{earlier.corrected}</span>
      </p>
    </div>
  );
}
