/**
 * Strategy pattern: how passwords are hashed (data-model.md User.passwordHash). The service only
 * knows this port; Argon2id is the production strategy, tests may plug a cheaper one.
 */
export abstract class PasswordHasher {
  abstract hash(password: string): Promise<string>;
  /** `false` for a wrong password or an unreadable hash; never throws for bad input. */
  abstract verify(hash: string, password: string): Promise<boolean>;
}
