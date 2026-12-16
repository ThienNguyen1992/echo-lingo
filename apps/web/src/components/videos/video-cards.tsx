import type { VideoCard as VideoCardData } from '@echo-lingo/contracts';

import { VideoCard } from '@/components/videos/video-card';

/** T031: the cards under a partner message, in the order the server chose (1–3). */
export function VideoCards({ cards }: { cards?: readonly VideoCardData[] }) {
  if (!cards || cards.length === 0) return null;
  return (
    <ul aria-label="Video gợi ý" className="flex w-full flex-col items-start gap-2">
      {cards.map((card) => (
        <VideoCard key={card.id} card={card} />
      ))}
    </ul>
  );
}
