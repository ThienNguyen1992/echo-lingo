import { DraftFingerprint } from '../src/topics/draft-fingerprint';
import type { SignableDraft } from '../src/topics/draft-fingerprint';

// T048 (feature 005, US3): DraftFingerprint HMAC over canonical draft fields.

const SECRET = 'topic-draft-secret-for-tests-only-0123456789';
const OTHER_SECRET = 'different-draft-secret-for-tests-0123456789';

const DRAFT: SignableDraft = {
  title: 'Returning a broken phone',
  summaryVi: 'Trả lại điện thoại bị hỏng.',
  category: 'situations',
  level: 'B1',
  scenario: {
    partnerRole: 'a shop assistant',
    learnerRole: 'a customer',
    setting: 'A phone repair counter on Saturday morning.',
    goals: ['Explain the problem', 'Ask for a refund'],
  },
  targetWords: [
    { text: 'receipt', forms: [] },
    { text: 'refund', forms: [] },
    { text: 'warranty', forms: [] },
    { text: 'screen', forms: [] },
    { text: 'exchange', forms: [] },
    { text: 'buy', forms: ['bought'] },
  ],
  request: 'returning a broken phone',
};

describe('DraftFingerprint', () => {
  const signer = new DraftFingerprint({ TOPIC_DRAFT_SECRET: SECRET });

  it('verifies when all fields match and rejects missing/malformed signatures', () => {
    const sig = signer.sign(DRAFT);
    expect(signer.verify(DRAFT, sig)).toBe(true);
    expect(signer.verify({ ...structuredClone(DRAFT) }, sig)).toBe(true);
    expect(signer.verify(DRAFT, undefined)).toBe(false);
    expect(signer.verify(DRAFT, 'not-valid')).toBe(false);
  });

  it('rejects any edited field', () => {
    const sig = signer.sign(DRAFT);
    expect(signer.verify({ ...DRAFT, title: 'Returning a phone' }, sig)).toBe(false);
    expect(signer.verify({ ...DRAFT, level: 'B2' }, sig)).toBe(false);
    expect(signer.verify({ ...DRAFT, summaryVi: 'Khác' }, sig)).toBe(false);
    expect(
      signer.verify(
        { ...DRAFT, scenario: { ...DRAFT.scenario, goals: ['Explain the problem', 'Leave'] } },
        sig,
      ),
    ).toBe(false);
    expect(
      signer.verify(
        {
          ...DRAFT,
          targetWords: [{ text: 'receipt', forms: ['receipts'] }, ...DRAFT.targetWords.slice(1)],
        },
        sig,
      ),
    ).toBe(false);
    expect(signer.verify({ ...DRAFT, request: 'changed request' }, sig)).toBe(false);
  });

  it('rejects a signature made with another secret', () => {
    const other = new DraftFingerprint({ TOPIC_DRAFT_SECRET: OTHER_SECRET });
    const sig = other.sign(DRAFT);
    expect(signer.verify(DRAFT, sig)).toBe(false);
  });
});
