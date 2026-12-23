import { Me, MemoryList } from '@echo-lingo/contracts';
import { z } from 'zod';

import { ApiError, apiAuthed, apiPatch } from '@/lib/api-client';
import { sessionUpdated } from '@/lib/auth-store';

export const memoriesKey = ['memories'] as const;

/** `GET /api/memories`: everything the partner remembers about the learner, newest first. */
export function getMemories(): Promise<MemoryList> {
  return apiAuthed('/api/memories', MemoryList);
}

/** `DELETE /api/memories/:id`; one that is already gone (404) counts as deleted. */
export async function deleteMemory(id: string): Promise<void> {
  try {
    await apiAuthed(`/api/memories/${id}`, z.undefined(), { method: 'DELETE' });
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;
  }
}

/** Saves the learner's choice in the profile (FR-015); the partner follows it from the next reply. */
export async function updateMemoryEnabled(memoryEnabled: boolean): Promise<void> {
  sessionUpdated({ user: await apiPatch('/api/users/me', { memoryEnabled }, Me) });
}
