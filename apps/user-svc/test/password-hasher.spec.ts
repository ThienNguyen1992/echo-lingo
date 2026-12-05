import { Argon2PasswordHasher } from '../src/auth/argon2-password-hasher';

// T016: the Argon2id strategy of PasswordHasher.

describe('Argon2PasswordHasher', () => {
  const hasher = new Argon2PasswordHasher();

  it('stores an Argon2id hash with the OWASP parameters, never the password', async () => {
    const hash = await hasher.hash('correct horse battery');
    expect(hash).not.toContain('correct horse battery');
    expect(hash).toMatch(/^\$argon2id\$v=19\$m=19456,t=2,p=1\$/);
  });

  it('salts every hash', async () => {
    const [a, b] = await Promise.all([hasher.hash('same password'), hasher.hash('same password')]);
    expect(a).not.toBe(b);
  });

  it('verifies the right password and rejects a wrong one', async () => {
    const hash = await hasher.hash('Mật khẩu 😀 dài');
    await expect(hasher.verify(hash, 'Mật khẩu 😀 dài')).resolves.toBe(true);
    await expect(hasher.verify(hash, 'mật khẩu 😀 dài')).resolves.toBe(false);
  });

  it('returns false for a hash it cannot read', async () => {
    await expect(hasher.verify('not-a-hash', 'whatever')).resolves.toBe(false);
  });
});
