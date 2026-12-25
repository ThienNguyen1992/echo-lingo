import { AUTH_ERROR_CODES } from '@echo-lingo/contracts';
import type { AuthResponse, LoginRequest, RegisterRequest } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { HttpStatus, Injectable } from '@nestjs/common';

import { Email } from '../domain/email';
import type { UserWithProfile } from '../persistence/records';
import { EmailAlreadyUsedError, UserRepository } from '../persistence/user.repository';
import { defaultDisplayName } from '../users/display-name';
import { toMe } from '../users/me.mapper';

import { AuthAudit } from './auth-audit';
import { PasswordHasher } from './password-hasher';
import { SessionService, sessionExpired } from './session.service';
import type { IssuedRefreshToken } from './session.service';
import { TokenService } from './token.service';

/** Body for the client + the refresh token the controller puts in the `el_rt` cookie. */
export interface SignInResult {
  body: AuthResponse;
  refreshToken: IssuedRefreshToken;
}

export const emailTaken = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    AUTH_ERROR_CODES.EMAIL_TAKEN,
    'An account with this email already exists',
  );

/** One answer for every sign-in failure, so it does not reveal which emails exist (FR-004). */
export const invalidCredentials = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    AUTH_ERROR_CODES.INVALID_CREDENTIALS,
    'Email or password is incorrect',
  );

/** Email + password accounts (User Story 1). */
@Injectable()
export class AuthService {
  /** Hash of a random password, verified when the account is missing so timing stays similar. */
  private decoyHash?: Promise<string>;

  constructor(
    private readonly users: UserRepository,
    private readonly hasher: PasswordHasher,
    private readonly tokens: TokenService,
    private readonly sessions: SessionService,
    private readonly audit: AuthAudit,
  ) {}

  async register(request: RegisterRequest): Promise<SignInResult> {
    const email = Email.parse(request.email);
    if (await this.users.findByEmail(email)) throw emailTaken();
    const passwordHash = await this.hasher.hash(request.password);
    try {
      const user = await this.users.create({
        email,
        passwordHash,
        emailVerified: false,
        displayName: request.displayName ?? defaultDisplayName(email),
      });
      this.audit.record('register', { userId: user.id });
      return await this.signIn(user);
    } catch (error) {
      // Two sign-ups with the same email at once: the unique index decides.
      if (error instanceof EmailAlreadyUsedError) throw emailTaken();
      throw error;
    }
  }

  async login(request: LoginRequest): Promise<SignInResult> {
    const email = Email.parse(request.email);
    const user = await this.users.findByEmail(email);
    // Google-only accounts (passwordHash null) fail exactly like unknown emails.
    const hash = user?.passwordHash ?? (await this.decoy());
    const valid = await this.hasher.verify(hash, request.password);
    if (!user?.passwordHash || !valid) {
      this.audit.record('login.failure', { reason: AUTH_ERROR_CODES.INVALID_CREDENTIALS });
      throw invalidCredentials();
    }
    this.audit.record('login.success', { userId: user.id });
    return this.signIn(user);
  }

  /** Access token + a new refresh-token family (one per sign-in). */
  async signIn(user: UserWithProfile): Promise<SignInResult> {
    return this.respond(user, await this.sessions.start(user.id));
  }

  /** POST /auth/refresh: rotates the refresh token and issues a fresh access token. */
  async refresh(token: string | undefined): Promise<SignInResult> {
    const { userId, refreshToken } = await this.sessions.rotate(token);
    const user = await this.users.findById(userId);
    if (!user) throw sessionExpired();
    return this.respond(user, refreshToken);
  }

  /** POST /auth/logout: ends this device's session (idempotent). */
  async logout(token: string | undefined): Promise<void> {
    const userId = await this.sessions.end(token);
    if (userId) this.audit.record('logout', { userId });
  }

  private async respond(
    user: UserWithProfile,
    refreshToken: IssuedRefreshToken,
  ): Promise<SignInResult> {
    const { token } = await this.tokens.sign({
      userId: user.id,
      onboardingCompleted: user.profile.onboardingCompleted,
    });
    return { body: { accessToken: token, user: toMe(user) }, refreshToken };
  }

  private decoy(): Promise<string> {
    this.decoyHash ??= this.hasher.hash(crypto.randomUUID());
    return this.decoyHash;
  }
}
