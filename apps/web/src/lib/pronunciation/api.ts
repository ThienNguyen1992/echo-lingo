import type { PronunciationSvcComponents, VoiceId } from '@echo-lingo/contracts';
import { z } from 'zod';

import { apiAuthed } from '@/lib/api-client';
import { fetchVoiceSample } from '@/lib/voice/voice-sample';

type Schemas = PronunciationSvcComponents['schemas'];

/** Types generated from pronunciation-svc's OpenAPI (packages/contracts, constitution II). */
export type PracticeCategory = Schemas['PracticeCategory'];
export type PracticeSentence = Schemas['PracticeSentence'];
export type PracticeWord = Schemas['PracticeWord'];
export type AssessmentResult = Schemas['AssessmentResult'];
export type WordResult = Schemas['WordResult'];
export type Hint = Schemas['Hint'];
export type MinimalPair = Schemas['MinimalPair'];
export type PairWord = Schemas['PairWord'];
export type Sound = Schemas['Sound'];

/** The service already validated these bodies; the client only checks they are objects. */
const body = <T>() =>
  z.custom<T>((value) => typeof value === 'object' && value !== null, {
    error: 'unexpected answer',
  });

/** The model voice is one fixed voice so the reference contour never changes (research R4). */
export const MODEL_VOICE: VoiceId = 'af_heart';

export async function fetchCategories(): Promise<PracticeCategory[]> {
  const result = await apiAuthed(
    '/api/pronunciation/practice/categories',
    body<Schemas['CategoriesOut']>(),
  );
  return result.items;
}

/** The sentences of one group, or of every group without `category`. */
export async function fetchSentences(category?: string): Promise<PracticeSentence[]> {
  const query = category === undefined ? '' : `?category=${encodeURIComponent(category)}`;
  const result = await apiAuthed(
    `/api/pronunciation/practice/sentences${query}`,
    body<Schemas['SentencesOut']>(),
  );
  return result.items;
}

/** The minimal pairs of one group, or of every group without `category` (empty: none offered). */
export async function fetchPairs(category?: string): Promise<MinimalPair[]> {
  const query = category === undefined ? '' : `?category=${encodeURIComponent(category)}`;
  const result = await apiAuthed(
    `/api/pronunciation/practice/pairs${query}`,
    body<Schemas['PairsOut']>(),
  );
  return result.items;
}

export async function fetchSounds(): Promise<Sound[]> {
  const result = await apiAuthed(
    '/api/pronunciation/practice/sounds',
    body<Schemas['SoundsOut']>(),
  );
  return result.items;
}

/** `POST /api/pronunciation/assess`: one recording of one sentence, scored. Nothing is stored. */
export function assess(recording: Blob, sentenceId: string): Promise<AssessmentResult> {
  const form = new FormData();
  form.append('audio', recording, 'recording');
  form.append('sentenceId', sentenceId);
  return apiAuthed('/api/pronunciation/assess', body<AssessmentResult>(), {
    method: 'POST',
    body: form,
  });
}

/**
 * The model reading of a sentence or a word through speech-svc (`/api/speech/tts`), as the address
 * of a sound to play and then revoke; null when it could not be made.
 */
export function modelAudio(
  text: string,
  speed: 'normal' | 'slow',
  voice: VoiceId = MODEL_VOICE,
): Promise<string | null> {
  return fetchVoiceSample(voice, speed, undefined, text);
}
