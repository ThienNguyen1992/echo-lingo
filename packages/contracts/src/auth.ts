import { z } from 'zod';

import { CefrLevel, Uuid } from './common.js';
import { CorrectionMode, DEFAULT_CORRECTION_MODE } from './corrections.js';
import { ERROR_CODES } from './errors.js';

/**
 * Accounts & profile contracts (feature 002, contracts/auth-api.md, data-model.md). Defined here
 * first so user-svc, the gateway and the web client share one shape (Principle II).
 */

/** data-model.md Profile.goals — what the learner practises for. */
export const LEARNING_GOALS = [
  'everyday_conversation',
  'travel',
  'job_interview',
  'work_communication',
  'ielts_speaking',
  'study_abroad',
] as const;
export const LearningGoal = z.enum(LEARNING_GOALS);
export type LearningGoal = z.infer<typeof LearningGoal>;

/**
 * Voices of the AI partner (Kokoro-82M, SD-19, feature 009): female and male in American and
 * British English. The first entry stays the default (data-model.md Profile.preferredVoice), and
 * older learner choices stay valid.
 */
export const VOICE_IDS = ['af_heart', 'am_michael', 'bf_emma', 'bm_george'] as const;
export const VoiceId = z.enum(VOICE_IDS);
export type VoiceId = z.infer<typeof VoiceId>;
export const DEFAULT_VOICE_ID: VoiceId = VOICE_IDS[0];

export const VOICE_ACCENTS = {
  af_heart: 'american',
  am_michael: 'american',
  bf_emma: 'british',
  bm_george: 'british',
} as const satisfies Record<VoiceId, 'american' | 'british'>;
export type VoiceAccent = (typeof VOICE_ACCENTS)[VoiceId];

export const SpeechRate = z.enum(['slow', 'normal']);
export type SpeechRate = z.infer<typeof SpeechRate>;

/** data-model.md User.email: trimmed, lower-cased, RFC format, ≤ 254 characters. */
export const Email = z.string().trim().toLowerCase().max(254).pipe(z.email());

/** FR-003: at least 8 characters; 128 caps the work a single hash request can cost. */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const Password = z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH);

/** data-model.md Profile.displayName: 1–50 characters, any Unicode (diacritics, emoji). */
export const DisplayName = z.string().trim().min(1).max(50);

/** 1–6 distinct goals once onboarding is done (data-model.md Profile.goals). */
export const Goals = z
  .array(LearningGoal)
  .min(1)
  .max(LEARNING_GOALS.length)
  .refine((goals) => new Set(goals).size === goals.length, { error: 'goals must be distinct' });

export const RegisterRequest = z.strictObject({
  email: Email,
  password: Password,
  displayName: DisplayName.optional(),
});
export type RegisterRequest = z.infer<typeof RegisterRequest>;

/** No length rule on sign-in: every failure is the same INVALID_CREDENTIALS (FR-004). */
export const LoginRequest = z.strictObject({
  email: Email,
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH),
});
export type LoginRequest = z.infer<typeof LoginRequest>;

/** PATCH /api/users/me — any subset of the editable fields. */
export const UpdateProfileRequest = z
  .strictObject({
    displayName: DisplayName,
    cefrLevel: CefrLevel,
    goals: Goals,
    preferredVoice: VoiceId,
    speechRate: SpeechRate,
    saveRecordings: z.boolean(),
    correctionMode: CorrectionMode,
    /** Feature 016: "Bật" or "Tắt"; there is no way back to "not asked". */
    memoryEnabled: z.boolean(),
  })
  .partial();
export type UpdateProfileRequest = z.infer<typeof UpdateProfileRequest>;

/**
 * Response header of PATCH /api/users/me carrying a new access token when its `onb` claim
 * changes (onboarding completed, research R6). The gateway exposes it to the browser (CORS).
 */
export const ACCESS_TOKEN_HEADER = 'x-access-token';

/** POST /api/users/me/password (FR-027). */
export const SetPasswordRequest = z
  .strictObject({ newPassword: Password, confirmPassword: z.string() })
  .refine((body) => body.newPassword === body.confirmPassword, {
    error: 'passwords do not match',
    path: ['confirmPassword'],
  });
export type SetPasswordRequest = z.infer<typeof SetPasswordRequest>;

export const AUTH_PROVIDERS = ['google'] as const;
export const AuthProvider = z.enum(AUTH_PROVIDERS);
export type AuthProvider = z.infer<typeof AuthProvider>;

/** The signed-in learner as every client sees it (contracts/auth-api.md "Shapes"). */
export const Me = z.object({
  id: Uuid,
  email: z.email(),
  emailVerified: z.boolean(),
  hasPassword: z.boolean(),
  linkedProviders: z.array(AuthProvider),
  profile: z.object({
    displayName: DisplayName,
    cefrLevel: CefrLevel.nullable(),
    goals: z.array(LearningGoal),
    preferredVoice: VoiceId,
    speechRate: SpeechRate,
    saveRecordings: z.boolean(),
    /** Feature 012: Balanced when the learner never chose (and for older payloads). */
    correctionMode: CorrectionMode.default(DEFAULT_CORRECTION_MODE),
    /** Feature 016: null = the learner was not asked yet (and for older payloads). */
    memoryEnabled: z.boolean().nullable().default(null),
    nativeLanguage: z.literal('vi'),
    avatarUrl: z.url().nullable(),
    onboardingCompleted: z.boolean(),
  }),
});
export type Me = z.infer<typeof Me>;

/** Body of register, login and refresh. */
export const AuthResponse = z.object({ accessToken: z.string().min(1), user: Me });
export type AuthResponse = z.infer<typeof AuthResponse>;

/** Error codes added by feature 002 (on top of feature 001's ERROR_CODES). */
export const AUTH_ERROR_CODES = {
  EMAIL_TAKEN: 'EMAIL_TAKEN',
  INVALID_CREDENTIALS: 'INVALID_CREDENTIALS',
  SESSION_EXPIRED: 'SESSION_EXPIRED',
  SESSION_REUSED: 'SESSION_REUSED',
  ORIGIN_NOT_ALLOWED: 'ORIGIN_NOT_ALLOWED',
  GOOGLE_UNAVAILABLE: 'GOOGLE_UNAVAILABLE',
  CANCELLED: 'CANCELLED',
  OIDC_STATE_INVALID: 'OIDC_STATE_INVALID',
  GOOGLE_EMAIL_UNVERIFIED: 'GOOGLE_EMAIL_UNVERIFIED',
  GOOGLE_IDENTITY_CONFLICT: 'GOOGLE_IDENTITY_CONFLICT',
} as const;
export type AuthErrorCode = (typeof AUTH_ERROR_CODES)[keyof typeof AUTH_ERROR_CODES];

/**
 * Google sign-in (contracts/auth-api.md): user-svc ends the round trip with a redirect to the web
 * page `GOOGLE_CALLBACK_PAGE?result=…` (session in `el_rt`) or `?error=…` — one of these values.
 */
export const GOOGLE_CALLBACK_PAGE = '/auth/callback';
export const GOOGLE_SIGN_IN_RESULTS = ['signed_in', 'created', 'linked'] as const;
export const GoogleSignInResult = z.enum(GOOGLE_SIGN_IN_RESULTS);
export type GoogleSignInResult = z.infer<typeof GoogleSignInResult>;
/** `error` values: refusals of the sign-in, plus INTERNAL_ERROR when user-svc itself failed. */
export const GOOGLE_SIGN_IN_ERRORS = [
  AUTH_ERROR_CODES.CANCELLED,
  AUTH_ERROR_CODES.OIDC_STATE_INVALID,
  AUTH_ERROR_CODES.GOOGLE_EMAIL_UNVERIFIED,
  AUTH_ERROR_CODES.GOOGLE_IDENTITY_CONFLICT,
  AUTH_ERROR_CODES.GOOGLE_UNAVAILABLE,
  ERROR_CODES.INTERNAL_ERROR,
] as const;
export const GoogleSignInError = z.enum(GOOGLE_SIGN_IN_ERRORS);
export type GoogleSignInError = z.infer<typeof GoogleSignInError>;

/** data-model.md AccessTokenClaims. */
export const ACCESS_TOKEN_ISSUER = 'echo-lingo/user-svc';
export const ACCESS_TOKEN_AUDIENCE = 'echo-lingo';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
export const REFRESH_COOKIE = 'el_rt';
export const OIDC_COOKIE = 'el_oidc';

export const AccessTokenClaims = z.object({
  sub: Uuid,
  iss: z.literal(ACCESS_TOKEN_ISSUER),
  aud: z.literal(ACCESS_TOKEN_AUDIENCE),
  iat: z.int().nonnegative(),
  exp: z.int().nonnegative(),
  /** Profile.onboardingCompleted — the web client sends new learners to onboarding first. */
  onb: z.boolean(),
});
export type AccessTokenClaims = z.infer<typeof AccessTokenClaims>;
