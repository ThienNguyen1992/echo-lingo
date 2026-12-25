import { Email as EmailSchema } from '@echo-lingo/contracts';

/** Thrown when a string is not an acceptable account email. */
export class InvalidEmailError extends Error {
  constructor() {
    super('Invalid email address');
    this.name = 'InvalidEmailError';
  }
}

/**
 * Value Object for data-model.md User.email: trimmed, lower-cased, RFC format, ≤ 254 characters.
 * Immutable and compared by value, so `An@Example.com ` and `an@example.com` are the same account.
 * The rule itself lives in @echo-lingo/contracts so the web form validates the same way.
 */
export class Email {
  private constructor(readonly value: string) {}

  static parse(raw: string): Email {
    const result = EmailSchema.safeParse(raw);
    if (!result.success) throw new InvalidEmailError();
    return new Email(result.data);
  }

  /** The part before `@`: the default display name of a password sign-up (data-model.md). */
  get localPart(): string {
    return this.value.slice(0, this.value.lastIndexOf('@'));
  }

  equals(other: Email): boolean {
    return this.value === other.value;
  }

  toString(): string {
    return this.value;
  }
}
