import type { TargetWord, TopicLevel, TopicScenario } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import type { Prisma, Topic as TopicRow } from '../generated/prisma/client';
import { PrismaService } from '../persistence/prisma.service';
import type { TopicRecord } from '../persistence/records';

import { TopicRepository } from './topic.repository';
import type {
  LibraryFilter,
  LibraryTopicInput,
  NewOwnTopic,
  TopicContent,
  TopicList,
  TopicPageRequest,
  UpsertOutcome,
} from './topic.repository';

/** A Prisma row as a record: the JSON columns were written from validated contract shapes. */
function toRecord(row: TopicRow): TopicRecord {
  return {
    ...row,
    level: row.level as TopicLevel,
    scenario: row.scenario as unknown as TopicScenario,
    targetWords: row.targetWords as unknown as TargetWord[],
  };
}

function contentData(content: TopicContent) {
  return {
    title: content.title,
    summaryVi: content.summaryVi,
    category: content.category,
    level: content.level,
    scenario: content.scenario as unknown as Prisma.InputJsonValue,
    targetWords: content.targetWords as unknown as Prisma.InputJsonValue,
  };
}

/** Adapter pattern: TopicRepository on the Prisma client. */
@Injectable()
export class PrismaTopicRepository extends TopicRepository {
  constructor(private readonly prisma: PrismaService) {
    super();
  }

  async listLibrary(filter: LibraryFilter, { skip, take }: TopicPageRequest): Promise<TopicList> {
    const where: Prisma.TopicWhereInput = {
      kind: 'library',
      ...(filter.level ? { level: filter.level } : {}),
      ...(filter.category ? { category: filter.category } : {}),
      ...(filter.q ? { title: { contains: filter.q, mode: 'insensitive' } } : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.topic.findMany({ where, orderBy: [{ title: 'asc' }, { id: 'asc' }], skip, take }),
      this.prisma.topic.count({ where }),
    ]);
    return { items: items.map(toRecord), total };
  }

  async findVisible(id: string, userId: string): Promise<TopicRecord | null> {
    const row = await this.prisma.topic.findFirst({
      where: { id, OR: [{ kind: 'library' }, { kind: 'own', ownerId: userId }] },
    });
    return row ? toRecord(row) : null;
  }

  async listOwn(userId: string, { skip, take }: TopicPageRequest): Promise<TopicList> {
    const where: Prisma.TopicWhereInput = { kind: 'own', ownerId: userId };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.topic.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take,
      }),
      this.prisma.topic.count({ where }),
    ]);
    return { items: items.map(toRecord), total };
  }

  async createOwn(userId: string, topic: NewOwnTopic): Promise<TopicRecord> {
    const row = await this.prisma.topic.create({
      data: { ...contentData(topic), kind: 'own', ownerId: userId, request: topic.request },
    });
    return toRecord(row);
  }

  async updateOwn(id: string, userId: string, content: TopicContent): Promise<TopicRecord | null> {
    const { count } = await this.prisma.topic.updateMany({
      where: { id, kind: 'own', ownerId: userId },
      data: contentData(content),
    });
    if (count === 0) return null;
    return toRecord(await this.prisma.topic.findUniqueOrThrow({ where: { id } }));
  }

  async deleteOwn(id: string, userId: string): Promise<boolean> {
    const { count } = await this.prisma.topic.deleteMany({
      where: { id, kind: 'own', ownerId: userId },
    });
    return count > 0;
  }

  async upsertLibrary(topic: LibraryTopicInput): Promise<UpsertOutcome> {
    const current = await this.prisma.topic.findUnique({
      where: { slug: topic.slug },
      select: { contentHash: true },
    });
    if (current?.contentHash === topic.contentHash) return 'unchanged';
    const data = { ...contentData(topic), contentHash: topic.contentHash };
    await this.prisma.topic.upsert({
      where: { slug: topic.slug },
      create: { ...data, kind: 'library', slug: topic.slug },
      update: data,
    });
    return current ? 'updated' : 'created';
  }
}
