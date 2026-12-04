import { APP_CONFIG } from '@echo-lingo/nest-common';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { OnApplicationBootstrap } from '@nestjs/common';

import { PasswordHasher } from '../auth/password-hasher';
import type { UserConfig } from '../config/env.schema';
import { Email } from '../domain/email';
import { ProfileRepository } from '../persistence/profile.repository';
import { EmailAlreadyUsedError, UserRepository } from '../persistence/user.repository';

/**
 * T023: the demo learner of the presentation (`DEMO_EMAIL` / `DEMO_PASSWORD`), created once when
 * user-svc starts with both settings. Already onboarded (B1, everyday conversation), so a demo
 * goes straight to the dashboard. Runs in the service rather than as `prisma db seed` because the
 * runtime image has no Prisma CLI; it never blocks startup.
 */
@Injectable()
export class DemoLearnerSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(DemoLearnerSeeder.name);

  constructor(
    @Inject(APP_CONFIG) private readonly config: Pick<UserConfig, 'DEMO_EMAIL' | 'DEMO_PASSWORD'>,
    private readonly users: UserRepository,
    private readonly profiles: ProfileRepository,
    private readonly hasher: PasswordHasher,
  ) {}

  async onApplicationBootstrap(): Promise<void> {
    try {
      const result = await this.seed();
      if (result !== 'skipped') this.logger.log(`Demo learner ${result}`);
    } catch (error) {
      this.logger.warn(
        `Demo learner not seeded: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }

  /** Idempotent: an existing account with the demo email is left untouched. */
  async seed(): Promise<'created' | 'exists' | 'skipped'> {
    const { DEMO_EMAIL, DEMO_PASSWORD } = this.config;
    if (!DEMO_EMAIL || !DEMO_PASSWORD) return 'skipped';
    const email = Email.parse(DEMO_EMAIL);
    if (await this.users.findByEmail(email)) return 'exists';
    try {
      const user = await this.users.create({
        email,
        passwordHash: await this.hasher.hash(DEMO_PASSWORD),
        emailVerified: false,
        displayName: 'Demo Learner',
      });
      await this.profiles.update(user.id, {
        cefrLevel: 'B1',
        goals: ['everyday_conversation'],
        onboardingCompleted: true,
      });
      return 'created';
    } catch (error) {
      // Two replicas starting together: the other one created it.
      if (error instanceof EmailAlreadyUsedError) return 'exists';
      throw error;
    }
  }
}
