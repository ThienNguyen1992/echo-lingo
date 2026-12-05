import { CefrLevel, InvalidCefrLevelError } from '../src/domain/cefr-level';
import { Email, InvalidEmailError } from '../src/domain/email';

// T011: value objects of the account domain (data-model.md User.email, Profile.cefrLevel).

describe('Email', () => {
  it('normalises case and spaces, so two spellings are one account', () => {
    const a = Email.parse('  An.Nguyen@Example.COM ');
    const b = Email.parse('an.nguyen@example.com');
    expect(a.value).toBe('an.nguyen@example.com');
    expect(a.equals(b)).toBe(true);
    expect(String(a)).toBe('an.nguyen@example.com');
  });

  it('gives the local part for the default display name', () => {
    expect(Email.parse('minh.tran@example.com').localPart).toBe('minh.tran');
  });

  it.each(['', 'plain', 'a@', '@example.com', 'a b@example.com', `${'x'.repeat(250)}@ex.com`])(
    'rejects %p',
    (raw) => {
      expect(() => Email.parse(raw)).toThrow(InvalidEmailError);
    },
  );

  it('accepts exactly 254 characters', () => {
    const local = 'x'.repeat(254 - '@example.com'.length);
    expect(Email.parse(`${local}@example.com`).value).toHaveLength(254);
  });
});

describe('CefrLevel', () => {
  it('parses A1 … C2 and keeps their order', () => {
    const a1 = CefrLevel.parse('A1');
    const b2 = CefrLevel.parse('B2');
    expect(a1.rank).toBe(0);
    expect(CefrLevel.parse('C2').rank).toBe(5);
    expect(b2.isAtLeast(a1)).toBe(true);
    expect(a1.isAtLeast(b2)).toBe(false);
    expect(b2.isAtLeast(b2)).toBe(true);
  });

  it('returns one shared instance per level', () => {
    expect(CefrLevel.parse('B1')).toBe(CefrLevel.of('B1'));
    expect(CefrLevel.of('B1').equals(CefrLevel.of('B1'))).toBe(true);
    expect(String(CefrLevel.of('C1'))).toBe('C1');
  });

  it.each(['', 'b1', 'D1', 'A0', 'C3'])('rejects %p', (raw) => {
    expect(() => CefrLevel.parse(raw)).toThrow(InvalidCefrLevelError);
  });
});
