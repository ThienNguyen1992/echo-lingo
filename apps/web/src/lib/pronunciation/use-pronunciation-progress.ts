'use client';

import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { apiAuthed } from '@/lib/api-client';
import { latestScores } from '@/lib/pronunciation/progress-scores';
import type { LatestScores } from '@/lib/pronunciation/progress-scores';

const anyObject = z.custom<unknown>((value) => typeof value === 'object' && value !== null, {
  error: 'unexpected answer',
});

const NONE: LatestScores = {};

/**
 * The learner's latest score per group (`GET /api/users/me/pronunciation-progress`). It is a
 * nicety: when it fails (or the service is not there yet) the cards simply show no score.
 */
export function usePronunciationProgress(): LatestScores {
  const progress = useQuery({
    queryKey: ['pronunciation', 'progress'],
    queryFn: () => apiAuthed('/api/users/me/pronunciation-progress', anyObject),
    retry: false,
    staleTime: 0,
  });
  return progress.data === undefined ? NONE : latestScores(progress.data);
}
