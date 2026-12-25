import type { StaticImageData } from 'next/image';

import aeVsE from '@/assets/pronunciation/ae-vs-e.svg';
import consonantClusters from '@/assets/pronunciation/consonant-clusters.svg';
import edEndings from '@/assets/pronunciation/ed-endings.svg';
import finalConsonants from '@/assets/pronunciation/final-consonants.svg';
import sEndings from '@/assets/pronunciation/s-endings.svg';
import shVsS from '@/assets/pronunciation/sh-vs-s.svg';
import thSounds from '@/assets/pronunciation/th-sounds.svg';
import vowelLength from '@/assets/pronunciation/vowel-length.svg';
import wordStress from '@/assets/pronunciation/word-stress.svg';

/** The drawing of each group, by the `illustration` file name its content gives (research R7). */
const DRAWINGS: Record<string, StaticImageData> = {
  'final-consonants.svg': finalConsonants as StaticImageData,
  'th-sounds.svg': thSounds as StaticImageData,
  'sh-vs-s.svg': shVsS as StaticImageData,
  'ae-vs-e.svg': aeVsE as StaticImageData,
  'ed-endings.svg': edEndings as StaticImageData,
  's-endings.svg': sEndings as StaticImageData,
  'vowel-length.svg': vowelLength as StaticImageData,
  'consonant-clusters.svg': consonantClusters as StaticImageData,
  'word-stress.svg': wordStress as StaticImageData,
};

export function illustrationOf(fileName: string): StaticImageData | undefined {
  return DRAWINGS[fileName];
}
