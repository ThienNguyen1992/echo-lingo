import { describe, expect, it } from 'vitest';

import {
  DisplayName,
  Email,
  GOOGLE_SIGN_IN_ERRORS,
  Goals,
  GoogleSignInError,
  GoogleSignInResult,
  LoginRequest,
  Me,
  RegisterRequest,
  SetPasswordRequest,
  UpdateProfileRequest,
  VOICE_ACCENTS,
  VOICE_IDS,
} from '../src/index.js';

// T006 (feature 002): the request rules shared by user-svc, the gateway and the web client.

describe('Email', () => {
  it('trims and lower-cases before validating', () => {
    expect(Email.parse('  An.Nguyen@Example.COM ')).toBe('an.nguyen@example.com');
  });

  it.each(['not-an-email', 'a@', '@example.com', `${'x'.repeat(250)}@ex.com`])(
    'rejects %s',
    (email) => {
      expect(Email.safeParse(email).success).toBe(false);
    },
  );
});

describe('RegisterRequest', () => {
  const valid = { email: 'an@example.com', password: '12345678' };

  it('accepts an email and an 8-character password; the display name is optional', () => {
    expect(RegisterRequest.parse(valid)).toEqual(valid);
    expect(RegisterRequest.parse({ ...valid, displayName: 'Nguyễn An 😀' }).displayName).toBe(
      'Nguyễn An 😀',
    );
  });

  it('rejects a password shorter than 8 characters (FR-003)', () => {
    expect(RegisterRequest.safeParse({ ...valid, password: '1234567' }).success).toBe(false);
  });

  it('rejects unknown fields', () => {
    expect(RegisterRequest.safeParse({ ...valid, isAdmin: true }).success).toBe(false);
  });
});

describe('DisplayName', () => {
  it.each([
    ['empty', '', false],
    ['only spaces', '   ', false],
    ['1 character', 'A', true],
    ['50 characters', 'a'.repeat(50), true],
    ['51 characters', 'a'.repeat(51), false],
  ])('%s → %s', (_label, value, ok) => {
    expect(DisplayName.safeParse(value).success).toBe(ok);
  });
});

describe('Goals', () => {
  it('needs at least one goal', () => {
    expect(Goals.safeParse([]).success).toBe(false);
  });

  it('accepts one goal', () => {
    expect(Goals.safeParse(['travel']).success).toBe(true);
  });

  it('rejects 7 goals (there are only 6 distinct ones)', () => {
    const seven = [
      'everyday_conversation',
      'travel',
      'job_interview',
      'work_communication',
      'ielts_speaking',
      'study_abroad',
      'travel',
    ];
    expect(Goals.safeParse(seven).success).toBe(false);
  });

  it('rejects duplicates and unknown goals', () => {
    expect(Goals.safeParse(['travel', 'travel']).success).toBe(false);
    expect(Goals.safeParse(['karaoke']).success).toBe(false);
  });
});

describe('UpdateProfileRequest', () => {
  it('accepts any subset of the editable fields', () => {
    expect(UpdateProfileRequest.parse({})).toEqual({});
    expect(UpdateProfileRequest.parse({ cefrLevel: 'B1', speechRate: 'slow' })).toEqual({
      cefrLevel: 'B1',
      speechRate: 'slow',
    });
  });

  it('accepts all four American/British voices and rejects unknown values', () => {
    expect(VOICE_IDS).toEqual(['af_heart', 'am_michael', 'bf_emma', 'bm_george']);
    expect(VOICE_ACCENTS).toEqual({
      af_heart: 'american',
      am_michael: 'american',
      bf_emma: 'british',
      bm_george: 'british',
    });
    for (const voice of VOICE_IDS) {
      expect(UpdateProfileRequest.parse({ preferredVoice: voice }).preferredVoice).toBe(voice);
    }
    expect(UpdateProfileRequest.safeParse({ preferredVoice: 'robot' }).success).toBe(false);
  });

  it('rejects an unknown level, voice or field', () => {
    expect(UpdateProfileRequest.safeParse({ cefrLevel: 'D1' }).success).toBe(false);
    expect(UpdateProfileRequest.safeParse({ preferredVoice: 'robot' }).success).toBe(false);
    expect(UpdateProfileRequest.safeParse({ email: 'x@example.com' }).success).toBe(false);
  });
});

describe('SetPasswordRequest', () => {
  it('requires both passwords to match', () => {
    expect(
      SetPasswordRequest.safeParse({ newPassword: 'long-enough', confirmPassword: 'long-enough' })
        .success,
    ).toBe(true);
    const mismatch = SetPasswordRequest.safeParse({
      newPassword: 'long-enough',
      confirmPassword: 'different',
    });
    expect(mismatch.success).toBe(false);
    expect(mismatch.error?.issues[0]?.path).toEqual(['confirmPassword']);
  });
});

describe('LoginRequest', () => {
  it('does not apply the 8-character rule (every failure is INVALID_CREDENTIALS)', () => {
    expect(LoginRequest.safeParse({ email: 'an@example.com', password: 'short' }).success).toBe(
      true,
    );
  });
});

describe('Me', () => {
  it('describes a learner who has not finished onboarding yet', () => {
    const me = {
      id: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
      email: 'an@example.com',
      emailVerified: false,
      hasPassword: true,
      linkedProviders: [],
      profile: {
        displayName: 'an',
        cefrLevel: null,
        goals: [],
        preferredVoice: VOICE_IDS[0],
        speechRate: 'normal',
        saveRecordings: true,
        correctionMode: 'balanced',
        memoryEnabled: null,
        nativeLanguage: 'vi',
        avatarUrl: null,
        onboardingCompleted: false,
      },
    };
    expect(Me.parse(me)).toEqual(me);
  });

  it('reads an older payload: Balanced (feature 012), memory not asked yet (feature 016)', () => {
    const profile = {
      displayName: 'an',
      cefrLevel: null,
      goals: [],
      preferredVoice: VOICE_IDS[0],
      speechRate: 'normal',
      saveRecordings: true,
      nativeLanguage: 'vi',
      avatarUrl: null,
      onboardingCompleted: false,
    };
    const parsed = Me.parse({
      id: '7d0e8c1e-3d7b-4d7a-9a55-0c2b9a1f6b10',
      email: 'an@example.com',
      emailVerified: false,
      hasPassword: true,
      linkedProviders: [],
      profile,
    });
    expect(parsed.profile.correctionMode).toBe('balanced');
    expect(parsed.profile.memoryEnabled).toBeNull();
  });
});

describe('UpdateProfileRequest.correctionMode (feature 012)', () => {
  it('accepts one of the three modes and refuses anything else', () => {
    for (const mode of ['fluency_first', 'balanced', 'accuracy_first']) {
      expect(UpdateProfileRequest.safeParse({ correctionMode: mode }).success).toBe(true);
    }
    expect(UpdateProfileRequest.safeParse({ correctionMode: 'strict' }).success).toBe(false);
  });
});

describe('UpdateProfileRequest.memoryEnabled (feature 016)', () => {
  it('accepts on and off, and no way back to "not asked"', () => {
    for (const memoryEnabled of [true, false]) {
      expect(UpdateProfileRequest.parse({ memoryEnabled })).toEqual({ memoryEnabled });
    }
    expect(UpdateProfileRequest.safeParse({ memoryEnabled: null }).success).toBe(false);
    expect(UpdateProfileRequest.safeParse({ memoryEnabled: 'true' }).success).toBe(false);
  });
});

describe('Google callback values (T074)', () => {
  it('accepts the three results and nothing else', () => {
    for (const r of ['signed_in', 'created', 'linked']) expect(GoogleSignInResult.parse(r)).toBe(r);
    expect(GoogleSignInResult.safeParse('token').success).toBe(false);
  });

  it('lists every refusal code once, plus INTERNAL_ERROR', () => {
    expect(new Set(GOOGLE_SIGN_IN_ERRORS).size).toBe(GOOGLE_SIGN_IN_ERRORS.length);
    expect(GoogleSignInError.parse('OIDC_STATE_INVALID')).toBe('OIDC_STATE_INVALID');
    expect(GoogleSignInError.parse('INTERNAL_ERROR')).toBe('INTERNAL_ERROR');
    expect(GoogleSignInError.safeParse('INVALID_CREDENTIALS').success).toBe(false);
  });
});
