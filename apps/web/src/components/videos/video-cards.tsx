import type { VideoCard as VideoCardData } from '@echo-lingo/contracts';

import { VideoCard } from '@/components/videos/video-card';
import { VIDEO_COPY } from '@/lib/videos/copy';

/** T031: the cards under a partner message, in the order the server chose (1–3). */
export function VideoCards({
  cards,
  messageId,
  onWatched,
}: {
  cards?: readonly VideoCardData[];
  messageId?: string;
  onWatched?: (messageId: string, videoId: string) => void;
}) {
  if (!cards || cards.length === 0) return null;
  return (
    <ul aria-label={VIDEO_COPY.listLabel} className="flex w-full flex-col items-start gap-2">
      {cards.map((card) => (
        <VideoCard key={card.id} card={card} messageId={messageId} onWatched={onWatched} />
      ))}
    </ul>
  );
}
