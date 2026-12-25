import { ERROR_CODES, Uuid } from '@echo-lingo/contracts';
import type { MemoryList } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { MemoryRepository } from './memory.repository';

/** Feature 016 (FR-013, FR-014, FR-016): the page "AI nhớ gì về bạn". Works also while memory is off. */
@Injectable()
export class MemoriesService {
  constructor(private readonly memories: MemoryRepository) {}

  async list(userId: string): Promise<MemoryList> {
    const memories = await this.memories.list(userId);
    return {
      memories: memories.map((memory) => ({
        ...memory,
        lastSeenAt: memory.lastSeenAt.toISOString(),
      })),
    };
  }

  /** 404 for an unknown or malformed id and for another learner's memory: one answer for all three. */
  async delete(userId: string, id: string): Promise<void> {
    const deleted = Uuid.safeParse(id).success && (await this.memories.delete(userId, id));
    if (!deleted) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Memory not found');
  }
}
