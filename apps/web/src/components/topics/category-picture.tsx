import type { TopicCategory } from '@echo-lingo/contracts';
import Image from 'next/image';
import type { StaticImageData } from 'next/image';

import culture from '@/assets/emoji/culture.png';
import everyday from '@/assets/emoji/everyday.png';
import health from '@/assets/emoji/health.png';
import situations from '@/assets/emoji/situations.png';
import society from '@/assets/emoji/society.png';
import technology from '@/assets/emoji/technology.png';
import travel from '@/assets/emoji/travel.png';
import workStudy from '@/assets/emoji/work-study.png';
import { PictureTile } from '@/components/picture-tile';

/** One picture and one colour for each topic group; a new group without them does not compile. */
const PICTURES: Record<TopicCategory, { image: StaticImageData; tint: string }> = {
  everyday: { image: everyday, tint: 'bg-orange-100 dark:bg-orange-950' },
  situations: { image: situations, tint: 'bg-pink-100 dark:bg-pink-950' },
  work_study: { image: workStudy, tint: 'bg-blue-100 dark:bg-blue-950' },
  travel: { image: travel, tint: 'bg-sky-100 dark:bg-sky-950' },
  health: { image: health, tint: 'bg-red-100 dark:bg-red-950' },
  technology: { image: technology, tint: 'bg-violet-100 dark:bg-violet-950' },
  culture: { image: culture, tint: 'bg-amber-100 dark:bg-amber-950' },
  society: { image: society, tint: 'bg-emerald-100 dark:bg-emerald-950' },
};

/** The picture of a topic group on its coloured tile. */
export function CategoryPicture({
  category,
  className,
}: {
  category: TopicCategory;
  className?: string;
}) {
  return <PictureTile {...PICTURES[category]} className={className} />;
}

/** The same picture alone, small enough to stand in a line of text. */
export function CategoryIcon({ category }: { category: TopicCategory }) {
  return <Image src={PICTURES[category].image} alt="" sizes="20px" className="size-5" />;
}
