import {
  draftHasContactData,
  findContactData,
  redactContactData,
} from '../src/documents/contact-data';

describe('findContactData (FR-007)', () => {
  it.each([
    ['e-mail address', 'Contact hiring@acme-tech.io for details.', 'email'],
    ['dotted e-mail', 'Email: minh.nguyen99@university.edu.vn.', 'email'],
    ['+84 spaced phone', 'Call +84 912 345 678 during work hours.', 'phone'],
    ['+84 dotted phone', 'Phone +84.912.345.678', 'phone'],
    ['+84 dashed in parens', 'Tel: (+84) 912-345-678', 'phone'],
    ['local 0-prefixed compact', 'Phone 0912345678', 'phone'],
    ['local 0-prefixed spaced', 'Call 0901 234 567', 'phone'],
    ['local landline with area parens', 'Office (028) 3822 1234', 'phone'],
    ['US/international punctuated 10-digit', 'Reach me at 555-234-5678.', 'phone'],
  ])('detects %s', (_label, sample, expectedKind) => {
    const hits = findContactData(sample);
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits[0]?.kind).toBe(expectedKind);
  });

  it.each([
    ['single year', 'Graduated in 2024 with distinction.'],
    ['year range', 'Worked from 2020-2025 on backend systems.'],
    ['ISO date', 'Started on 2026-12-20.'],
    ['slash date', 'Submitted 20/12/2026 before noon.'],
    ['short dotted date', 'Version 01.02.2024 release notes.'],
    ['version string', 'Upgraded to API v13.0.1 and Python 3.12.4.'],
    ['counts and quantities', 'Handled 1,000,000 events and 6000 requests daily.'],
    ['short space-separated count', 'Team grew from 100 000 to 250 000 users.'],
  ])('avoids false positive on %s', (_label, sample) => {
    expect(findContactData(sample)).toEqual([]);
  });
});

describe('draftHasContactData', () => {
  const cleanDraft = {
    title: 'Backend engineer interview',
    summaryVi: 'Phỏng vấn vị trí kỹ sư backend.',
    scenario: {
      partnerRole: 'a senior hiring manager',
      learnerRole: 'a backend candidate',
      setting: 'A 30-minute video call discussing architecture from 2024.',
      goals: ['Explain API scaling', 'Describe database tuning'],
    },
    targetWords: [
      { text: 'throughput', forms: [] },
      { text: 'latency', forms: [] },
      { text: 'index', forms: [] },
      { text: 'cache', forms: [] },
      { text: 'rollback', forms: [] },
      { text: 'shard', forms: [] },
    ],
  };

  it('returns false when no field contains contact data', () => {
    expect(draftHasContactData(cleanDraft)).toBe(false);
  });

  it('detects contact data hidden in scenario setting or goals', () => {
    expect(
      draftHasContactData({
        ...cleanDraft,
        scenario: {
          ...cleanDraft.scenario,
          setting: 'Call 0912 345 678 before joining the lobby.',
        },
      }),
    ).toBe(true);
    expect(
      draftHasContactData({
        ...cleanDraft,
        scenario: {
          ...cleanDraft.scenario,
          goals: ['Ask about hr@company.com', 'Confirm schedule'],
        },
      }),
    ).toBe(true);
  });
});

// T014 (feature 014, FR-016): learner sentences are cleaned before the generator sees them.
describe('redactContactData', () => {
  it.each([
    ['My email is lan.nguyen@example.com and I like tea.', 'My email is [removed] and I like tea.'],
    ['Call me at +84 912 345 678 or 0901234567.', 'Call me at [removed] or [removed].'],
    ['Reach me at 555-234-5678, a@b.co', 'Reach me at [removed], [removed]'],
  ])('replaces every address and number in "%s"', (text, expected) => {
    expect(redactContactData(text)).toBe(expected);
    expect(findContactData(redactContactData(text))).toEqual([]);
  });

  it('keeps ordinary sentences, years and counts as they are', () => {
    const text = 'I go to Da Nang in 2024 with 3 friends and spent 1,000,000 dong.';
    expect(redactContactData(text)).toBe(text);
  });
});
