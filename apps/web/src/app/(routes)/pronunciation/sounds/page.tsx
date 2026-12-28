import type { Metadata } from 'next';

import { SoundChart } from '@/components/pronunciation/sound-chart';
import { SOUNDS_TITLE } from '@/lib/pronunciation/labels';

export const metadata: Metadata = { title: SOUNDS_TITLE };

export default function SoundsPage() {
  return <SoundChart />;
}
