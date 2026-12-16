import { CustomAssessmentResult } from '@echo-lingo/contracts';

import { apiAuthed } from '@/lib/api-client';

/**
 * T056 (feature 012, FR-023, FR-025): `POST /api/pronunciation/assess/custom`, one recording of the
 * corrected sentence scored by Pronunciation Practice (feature 008). Nothing is stored: not the
 * recording, not the sentence, and the saved mistake is not touched.
 */
export function sayAgain(recording: Blob, sentence: string): Promise<CustomAssessmentResult> {
  const form = new FormData();
  form.append('audio', recording, 'recording');
  form.append('text', sentence);
  return apiAuthed('/api/pronunciation/assess/custom', CustomAssessmentResult, {
    method: 'POST',
    body: form,
  });
}
