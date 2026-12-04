import { Injectable } from '@nestjs/common';

import { PrismaService } from './prisma.service';
import type { RefreshTokenRecord } from './records';

export interface NewRefreshToken {
  userId: string;
  familyId: string;
  /** SHA-256 hex of the raw token; the raw token is never stored (data-model.md). */
  tokenHash: string;
  expiresAt: Date;
}

/** Repository pattern for data-model.md RefreshToken. */
export abstract class RefreshTokenRepository {
  abstract create(token: NewRefreshToken): Promise<RefreshTokenRecord>;
  abstract findByHash(tokenHash: string): Promise<RefreshTokenRecord | null>;
  /**
   * Rotation: stores the successor and marks `currentId` as replaced in one transaction. Returns
   * `null` when `currentId` was already replaced or revoked (a concurrent refresh won the race).
   */
  abstract rotate(currentId: string, next: NewRefreshToken): Promise<RefreshTokenRecord | null>;
  abstract revoke(id: string, at: Date): Promise<void>;
  /** Sign-out everywhere: reuse detection and safe-merge link (research R2, R5). */
  abstract revokeAllForUser(userId: string, at: Date): Promise<number>;
}

/** Adapter pattern: RefreshTokenRepository on the Prisma client. */
@Injectable()
export class PrismaRefreshTokenRepository extends RefreshTokenRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  create(token: NewRefreshToken): Promise<RefreshTokenRecord> {
    return this.prisma.refreshToken.create({ data: token });
  }

  findByHash(tokenHash: string): Promise<RefreshTokenRecord | null> {
    return this.prisma.refreshToken.findUnique({ where: { tokenHash } });
  }

  rotate(currentId: string, next: NewRefreshToken): Promise<RefreshTokenRecord | null> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.refreshToken.create({ data: next });
      // Conditional update: only an active token can be replaced, so two refreshes with the
      // same token cannot both succeed.
      const { count } = await tx.refreshToken.updateMany({
        where: { id: currentId, replacedById: null, revokedAt: null },
        data: { replacedById: created.id },
      });
      if (count === 1) return created;
      await tx.refreshToken.delete({ where: { id: created.id } });
      return null;
    });
  }

  async revoke(id: string, at: Date): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: { id, revokedAt: null },
      data: { revokedAt: at },
    });
  }

  async revokeAllForUser(userId: string, at: Date): Promise<number> {
    const { count } = await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: at },
    });
    return count;
  }
}
