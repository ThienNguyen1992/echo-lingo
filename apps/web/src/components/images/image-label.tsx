import type { ImageCard } from '@echo-lingo/contracts';

import { IMAGE_COPY } from '@/lib/images/copy';
import { creditLinks, imageLabel, LINK_REL, PROVIDER_NAMES } from '@/lib/images/label';

const LINK = 'underline underline-offset-2 hover:text-foreground';

/**
 * T035 (feature 007, FR-009, FR-010): the source line under a picture, "Ảnh thật · Unsplash · <tên>"
 * or "Ảnh của bạn". On a real photo the service and the photographer are links (the provider's
 * credit rule), each only when the address is a page of the photo service.
 */
export function ImageLabel({ card }: { card: ImageCard }) {
  if (card.kind === 'upload')
    return <p className="text-xs text-muted-foreground">{imageLabel(card)}</p>;
  const { service, photographer } = creditLinks(card);
  return (
    <p className="text-xs text-muted-foreground" data-testid="image-label">
      {IMAGE_COPY.stockPrefix} · <Credit href={service} text={PROVIDER_NAMES[card.provider]} /> ·{' '}
      <Credit href={photographer} text={card.photographer} />
    </p>
  );
}

function Credit({ href, text }: { href: string | null; text: string }) {
  if (!href) return <>{text}</>;
  return (
    <a href={href} target="_blank" rel={LINK_REL} className={LINK}>
      {text}
    </a>
  );
}
