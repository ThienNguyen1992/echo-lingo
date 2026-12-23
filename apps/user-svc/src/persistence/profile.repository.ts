import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { ProfileRecord } from './records';

/** The editable part of a profile (nativeLanguage stays `vi`). */
export type ProfileChanges = Partial<
  Pick<
    ProfileRecord,
    | 'displayName'
    | 'cefrLevel'
    | 'goals'
    | 'preferredVoice'
    | 'speechRate'
    | 'saveRecordings'
    | 'correctionMode'
    | 'memoryEnabled'
    | 'avatarUrl'
    | 'onboardingCompleted'
  >
>;

/** Repository pattern for data-model.md Profile (1:1 with User). */
export abstract class ProfileRepository {
  abstract findByUserId(userId: string): Promise<ProfileRecord | null>;
  abstract update(userId: string, changes: ProfileChanges): Promise<ProfileRecord>;
}

/** Adapter pattern: ProfileRepository on the Prisma client. */
@Injectable()
export class PrismaProfileRepository extends ProfileRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  findByUserId(userId: string): Promise<ProfileRecord | null> {
    return this.prisma.profile.findUnique({ where: { userId } });
  }

  update(userId: string, changes: ProfileChanges): Promise<ProfileRecord> {
    return this.prisma.profile.update({ where: { userId }, data: changes });
  }
}
