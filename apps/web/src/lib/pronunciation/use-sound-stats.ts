'use client';

import { PronunciationSounds } from '@echo-lingo/contracts';
import { useQuery } from '@tanstack/react-query';

import { apiAuthed } from '@/lib/api-client';

/**
 * The learner's sound map (`GET /api/users/me/pronunciation-sounds`). A nicety: until it arrives,
 * or when it fails, the answer is undefined and the chart is the plain one.
 */
export function useSoundStats() {
  return useQuery({
    queryKey: ['pronunciation', 'sound-stats'],
    queryFn: () => apiAuthed('/api/users/me/pronunciation-sounds', PronunciationSounds),
    retry: false,
    staleTime: 0,
  }).data?.sounds;
}
