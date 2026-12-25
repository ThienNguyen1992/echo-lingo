import {
  ACCESS_TOKEN_HEADER,
  SetPasswordRequest,
  UpdateProfileRequest,
} from '@echo-lingo/contracts';

import { ZodBodyPipe } from '../common/zod-body.pipe';

/**
 * T050: PATCH /users/me body — any subset of the editable fields (contracts UpdateProfileRequest):
 * displayName 1–50 characters (any Unicode, trimmed), cefrLevel A1–C2, goals 1–6 distinct,
 * preferredVoice in VOICE_IDS, speechRate slow|normal, saveRecordings boolean,
 * correctionMode fluency_first|balanced|accuracy_first (feature 012), memoryEnabled boolean
 * (feature 016). Unknown keys — `nativeLanguage`, `onboardingCompleted`, `id`… — are refused. Any failure → 400
 * VALIDATION_FAILED with one `details.issues[]` entry per field, and nothing is saved (FR-019).
 */
export const updateProfilePipe = new ZodBodyPipe(UpdateProfileRequest);

/** POST /users/me/password: `newPassword` (8–128) twice; a mismatch fails on `confirmPassword`. */
export const setPasswordPipe = new ZodBodyPipe(SetPasswordRequest);

export { ACCESS_TOKEN_HEADER, SetPasswordRequest, UpdateProfileRequest };
