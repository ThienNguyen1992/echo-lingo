import { Email, InvalidEmailError } from '../src/domain/email';

// T011: value object of the account domain (data-model.md User.email).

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
