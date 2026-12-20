import type {
  AuthProvider,
  CefrLevel,
  CorrectionMode,
  LearningGoal,
  SpeechRate,
} from '@echo-lingo/contracts';

/**
 * Rows of user_db as the rest of user-svc sees them (data-model.md). Plain data with the shared
 * contract types, so services never import the generated Prisma types.
 */

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string | null;
  emailVerified: boolean;
  passwordChangedAt: Date | null;
  createdAt: Date;
}

export interface ProfileRecord {
  userId: string;
  displayName: string;
  cefrLevel: CefrLevel | null;
  goals: LearningGoal[];
  /** One of VOICE_IDS; stored as text so a voice swap (SU-23) needs no migration. */
  preferredVoice: string;
  speechRate: SpeechRate;
  saveRecordings: boolean;
  /** Feature 012: Balanced by default. */
  correctionMode: CorrectionMode;
  nativeLanguage: string;
  avatarUrl: string | null;
  onboardingCompleted: boolean;
  updatedAt: Date;
}

export interface UserWithProfile extends UserRecord {
  profile: ProfileRecord;
  identities: IdentityRecord[];
}

export interface RefreshTokenRecord {
  id: string;
  userId: string;
  familyId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
  replacedById: string | null;
  createdAt: Date;
}

export interface IdentityRecord {
  id: string;
  userId: string;
  provider: AuthProvider;
  providerSubject: string;
  emailAtLink: string;
  linkedAt: Date;
}

/** A stored event waiting for (or past) publication, as in conversation-svc (feature 015). */
export interface OutboxRecord {
  eventId: string;
  type: string;
  envelope: unknown;
  createdAt: Date;
  publishedAt: Date | null;
}
