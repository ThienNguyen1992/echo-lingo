import Image from 'next/image';
import type { StaticImageData } from 'next/image';

import { cn } from '@/lib/utils';

/**
 * A colourful picture on a soft tile. Decoration only: the text next to it says the same. It moves a
 * little when the pointer is on the nearest `group`.
 */
export function PictureTile({
  image,
  tint,
  className,
}: {
  image: StaticImageData;
  /** Background classes, for the light and the dark theme. */
  tint: string;
  className?: string;
}) {
  return (
    <span className={cn('grid size-16 shrink-0 place-items-center rounded-2xl', tint, className)}>
      <Image
        src={image}
        alt=""
        sizes="72px"
        className="size-3/4 transition-transform duration-300 motion-safe:group-hover:-rotate-6 motion-safe:group-hover:scale-110"
      />
    </span>
  );
}
