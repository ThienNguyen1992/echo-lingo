import type { ImageCard, StockImageCard } from '@echo-lingo/contracts';

import { IMAGE_COPY } from './copy.ts';

/** How a photo service is written on the source line (FR-009). */
export const PROVIDER_NAMES = { unsplash: 'Unsplash', pexels: 'Pexels' } as const;

/** Links to the photo services open in a new tab and send nothing about the page (FR-010). */
export const LINK_REL = 'noopener noreferrer';

const SERVICE_HOSTS = new Set(['unsplash.com', 'www.unsplash.com', 'pexels.com', 'www.pexels.com']);

/**
 * A link to a photo service page, kept exactly as given (its referral parameters stay), or null for
 * anything else: the card is data from outside and is never trusted as a destination.
 */
export function serviceLink(address: string): string | null {
  try {
    const url = new URL(address);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    return SERVICE_HOSTS.has(url.hostname) ? address : null;
  } catch {
    return null;
  }
}

/** The text of the source line: "Ảnh thật · Unsplash · <tên>" or "Ảnh của bạn". */
export function imageLabel(card: ImageCard): string {
  if (card.kind === 'upload') return IMAGE_COPY.ownLabel;
  return [IMAGE_COPY.stockPrefix, PROVIDER_NAMES[card.provider], card.photographer].join(' · ');
}

/** The text alternative of a picture: the service's own description, else the subject (FR-038). */
export function imageAlt(card: ImageCard): string {
  if (card.kind === 'upload') return IMAGE_COPY.ownLabel;
  const alt = card.alt.trim();
  if (alt) return alt;
  return card.subject.trim()
    ? `${IMAGE_COPY.noDescription}: ${card.subject.trim()}`
    : IMAGE_COPY.noDescription;
}

/** The two credit links of a stock photo: the service page and the photographer; null when unsafe. */
export function creditLinks(card: StockImageCard): {
  service: string | null;
  photographer: string | null;
} {
  return { service: serviceLink(card.pageUrl), photographer: serviceLink(card.photographerUrl) };
}

/** The address a card shows: the large one alone, the small one when several share a row. */
export function pictureSource(card: StockImageCard, shared: boolean): string {
  return shared ? card.thumbUrl : card.url;
}
