import { DEFAULT_VOICE_ID, VoiceId } from '@echo-lingo/contracts';
import type { Me } from '@echo-lingo/contracts';

import type { UserWithProfile } from '../persistence/records';

/** The signed-in learner as clients see it (contracts/auth-api.md "Shapes"); no secrets. */
export function toMe(user: UserWithProfile): Me {
  const { profile } = user;
  const voice = VoiceId.safeParse(profile.preferredVoice);
  return {
    id: user.id,
    email: user.email,
    emailVerified: user.emailVerified,
    hasPassword: user.passwordHash !== null,
    linkedProviders: user.identities.map((identity) => identity.provider),
    profile: {
      displayName: profile.displayName,
      cefrLevel: profile.cefrLevel,
      goals: profile.goals,
      // A voice id retired by a later voice swap falls back to the default (research R7).
      preferredVoice: voice.success ? voice.data : DEFAULT_VOICE_ID,
      speechRate: profile.speechRate,
      saveRecordings: profile.saveRecordings,
      correctionMode: profile.correctionMode,
      memoryEnabled: profile.memoryEnabled,
      nativeLanguage: 'vi',
      avatarUrl: profile.avatarUrl,
      onboardingCompleted: profile.onboardingCompleted,
    },
  };
}
