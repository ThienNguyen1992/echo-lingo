import { z } from 'zod';

import { LearningGoal } from './auth.js';
import type { CefrLevel } from './common.js';
import { Uuid } from './common.js';

/**
 * Topic contracts (feature 005, specs/005-topic-modes/contracts/topics-api.md and data-model.md).
 * Shared by conversation-svc, the gateway and the web client.
 */

/** data-model.md Enums TopicKind: ready-made (library) or written by one learner (own). */
export const TOPIC_KINDS = ['library', 'own'] as const;
export const TopicKind = z.enum(TOPIC_KINDS);
export type TopicKind = z.infer<typeof TopicKind>;

/**
 * data-model.md Enums TopicCategory: "Everyday life", "Situations", "Work & study",
 * "Travel", "Health & sports", "Technology", "Culture & entertainment", "Society & environment".
 */
export const TOPIC_CATEGORIES = [
  'everyday',
  'situations',
  'work_study',
  'travel',
  'health',
  'technology',
  'culture',
  'society',
] as const;
export const TopicCategory = z.enum(TOPIC_CATEGORIES);
export type TopicCategory = z.infer<typeof TopicCategory>;

/** data-model.md topics.level: A1–C1 only (C2 is not targeted). */
export const TOPIC_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'] as const satisfies readonly CefrLevel[];
export const TopicLevel = z.enum(TOPIC_LEVELS);
export type TopicLevel = z.infer<typeof TopicLevel>;

/** A learner level as a topic level: C2 learners are treated as C1 (spec Assumptions). */
export function topicLevelOf(level: CefrLevel): TopicLevel {
  return level === 'C2' ? 'C1' : level;
}

/** Length limits of every topic field (data-model.md; FR-002, FR-016, FR-017). */
export const TOPIC_LIMITS = {
  title: { min: 3, max: 80 },
  summaryVi: { min: 3, max: 160 },
  role: { min: 2, max: 120 },
  setting: { min: 10, max: 300 },
  goal: { min: 3, max: 120 },
  goals: { min: 2, max: 4 },
  word: { min: 1, max: 40 },
  words: { min: 6, max: 10 },
  forms: { max: 6 },
  request: { min: 3, max: 200 },
  query: { max: 60 },
} as const;

const text = ({ min, max }: { min: number; max: number }) => z.string().trim().min(min).max(max);

/** 1–3 words of letters, joined by spaces; apostrophes and hyphens inside a word. */
const WORD_PATTERN = /^[a-z]+(?:['-][a-z]+)*(?: [a-z]+(?:['-][a-z]+)*){0,2}$/;

/** A target word or short phrase, stored in lower case (data-model.md TargetWord.text). */
export const TargetWordText = z
  .string()
  .trim()
  .toLowerCase()
  .min(TOPIC_LIMITS.word.min)
  .max(TOPIC_LIMITS.word.max)
  .regex(WORD_PATTERN, { error: 'letters only, 1–3 words' });

/** data-model.md TargetWord: the word and the irregular forms that also count (FR-012). */
export const TargetWord = z.object({
  text: TargetWordText,
  forms: z.array(TargetWordText).max(TOPIC_LIMITS.forms.max).default([]),
});
export type TargetWord = z.infer<typeof TargetWord>;

/** 6–10 words, unique by text (data-model.md TargetWord). */
export const TargetWords = z
  .array(TargetWord)
  .min(TOPIC_LIMITS.words.min)
  .max(TOPIC_LIMITS.words.max)
  .refine((words) => new Set(words.map((w) => w.text)).size === words.length, {
    error: 'target words must be different',
  });

/** data-model.md TopicScenario: who plays whom, where, and what to achieve. */
export const TopicScenario = z.object({
  partnerRole: text(TOPIC_LIMITS.role),
  learnerRole: text(TOPIC_LIMITS.role),
  setting: text(TOPIC_LIMITS.setting),
  goals: z.array(text(TOPIC_LIMITS.goal)).min(TOPIC_LIMITS.goals.min).max(TOPIC_LIMITS.goals.max),
});
export type TopicScenario = z.infer<typeof TopicScenario>;

/** What the learner typed to get an own topic (data-model.md topics.request). */
export const TopicRequestText = text(TOPIC_LIMITS.request);

/** Every field of a topic a learner can review and edit (FR-002, FR-017). */
const topicFields = {
  title: text(TOPIC_LIMITS.title),
  summaryVi: text(TOPIC_LIMITS.summaryVi),
  category: TopicCategory,
  level: TopicLevel,
  scenario: TopicScenario,
  targetWords: TargetWords,
};

/** A generated or edited own topic before it is saved; `fingerprint` marks an unedited draft. */
export const TopicDraft = z.object({
  ...topicFields,
  request: TopicRequestText.optional(),
  fingerprint: z.string().max(200).optional(),
});
export type TopicDraft = z.infer<typeof TopicDraft>;

/** `POST /api/topics` and `PATCH /api/topics/:id` body; `copiedFrom` = the library topic copied. */
export const CreateTopicRequest = z.strictObject({
  ...TopicDraft.shape,
  copiedFrom: Uuid.optional(),
});
export type CreateTopicRequest = z.infer<typeof CreateTopicRequest>;

/** `POST /api/topics/drafts` body: what to talk about, at which level (FR-016). */
export const CreateTopicDraftRequest = z.strictObject({
  request: TopicRequestText,
  level: TopicLevel,
});
export type CreateTopicDraftRequest = z.infer<typeof CreateTopicDraftRequest>;

/** One topic in a list (library or "My topics"). */
export const TopicCard = z.object({
  id: Uuid,
  kind: TopicKind,
  title: z.string(),
  summaryVi: z.string(),
  category: TopicCategory,
  level: TopicLevel,
  targetWordCount: z.int().min(1).max(TOPIC_LIMITS.words.max),
  createdAt: z.iso.datetime(),
});
export type TopicCard = z.infer<typeof TopicCard>;

/** A whole topic; `request` only for the owner's own topics. */
export const Topic = TopicCard.extend({
  scenario: TopicScenario,
  targetWords: z.array(TargetWord),
  request: z.string().nullable(),
});
export type Topic = z.infer<typeof Topic>;

export const TOPIC_PAGE_SIZE = 24;

/** `GET /api/topics` and `GET /api/topics/mine`. */
export const TopicPage = z.object({
  items: z.array(TopicCard),
  page: z.int().min(1),
  pageSize: z.literal(TOPIC_PAGE_SIZE),
  total: z.int().min(0),
});
export type TopicPage = z.infer<typeof TopicPage>;

/** How many topics the home page proposes at once: one week of practice. */
export const LEARNING_PATH_SIZE = 3;

/**
 * `GET /api/topics/path`: the learner's next topics for their goals. `level` is the step they are on: it
 * is above `startLevel` (their own) once every topic of the lower levels is practised.
 */
export const LearningPath = z.object({
  goals: z.array(LearningGoal).min(1),
  startLevel: TopicLevel,
  level: TopicLevel,
  /** Topics of this step already practised, of `total`. */
  done: z.int().min(0),
  total: z.int().min(0),
  /** The whole way, from `startLevel` up to C1. */
  levels: z
    .array(z.object({ level: TopicLevel, done: z.int().min(0), total: z.int().min(0) }))
    .min(1),
  /** Different topics practised in the last 7 days, whatever their level. */
  thisWeek: z.int().min(0),
  /** Empty when every topic up to C1 is practised. */
  next: z.array(TopicCard).max(LEARNING_PATH_SIZE),
});
export type LearningPath = z.infer<typeof LearningPath>;

/** Query of `GET /topics`: filters, title search, page. */
export const TopicListQuery = z.object({
  level: TopicLevel.optional(),
  category: TopicCategory.optional(),
  q: z.string().trim().max(TOPIC_LIMITS.query.max).optional(),
  page: z.coerce.number().int().min(1).default(1),
});
export type TopicListQuery = z.infer<typeof TopicListQuery>;

/** The topic as a conversation started it; never changes (data-model.md sessions.topic_snapshot). */
export const TopicSnapshot = z.object({
  title: z.string(),
  summaryVi: z.string(),
  category: TopicCategory,
  level: TopicLevel,
  kind: TopicKind,
  scenario: TopicScenario,
  targetWords: z.array(TargetWord),
});
export type TopicSnapshot = z.infer<typeof TopicSnapshot>;

/** Why a typed or edited topic was refused (FR-018); the web shows a fixed Vietnamese sentence. */
export const TOPIC_REFUSALS = [
  'sexual',
  'violence',
  'self_harm',
  'hate',
  'illegal',
  'not_a_situation',
] as const;
export const TopicRefusal = z.enum(TOPIC_REFUSALS);
export type TopicRefusal = z.infer<typeof TopicRefusal>;

/** A target word the learner used, with the message that used it first (data-model.md). */
export const UsedWord = z.object({ word: z.string(), messageId: Uuid });
export type UsedWord = z.infer<typeof UsedWord>;

/** Target words used out of the total (end summary, History). */
export const TargetWordCount = z.object({ used: z.int().min(0), total: z.int().min(0) });
export type TargetWordCount = z.infer<typeof TargetWordCount>;
