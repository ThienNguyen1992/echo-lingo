import { StockImageCard } from '@echo-lingo/contracts';
import type {
  Correction,
  ImageCard,
  Message,
  SessionDetail,
  SessionSummary,
  VideoCard,
} from '@echo-lingo/contracts';

import { toSessionPlan } from '../mc/mc-planner';
import type {
  MessageImageRecord,
  MessageRecord,
  MessageVideoRecord,
  MistakeRecord,
  SessionRecord,
  SessionReportRecord,
  WordUseRecord,
} from '../persistence/records';
import type { SessionReportPayload } from '../reports/report-schema';
import { pointsToPractise, reviewTable } from '../reports/review-table';

/** A recording is kept 30 days (bucket lifecycle rule, data-model.md Message.audio_key). */
export const RECORDING_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/** Stored rows → the shapes of contracts/conversation-api.md (dates as ISO strings). */

/** A saved mistake as a card; `said` is the learner's message it belongs to (feature 012). */
export function toCorrection(record: MistakeRecord, said: string): Correction {
  return {
    id: record.id,
    messageId: record.messageId,
    kind: record.kind,
    category: record.category,
    said,
    wrong: record.wrong,
    corrected: record.corrected,
    natural: record.natural,
    explanationVi: record.explanationVi,
    dismissed: record.dismissedAt !== null,
    ...earlierOf(record),
  };
}

/** Feature 016 (FR-020): the earlier mistake as saved, unless the learner dismissed it later. */
function earlierOf({ similarMistake: earlier }: MistakeRecord): Pick<Correction, 'earlier'> {
  if (!earlier || earlier.dismissedAt) return {};
  return {
    earlier: {
      said: earlier.message.content,
      corrected: earlier.corrected,
      at: earlier.createdAt.toISOString(),
    },
  };
}

type NotOnCard = 'messageId' | 'position' | 'createdAt';

/** A video card as the page gets it (no description), saved or just found. */
export function toVideoCard(
  record: Omit<MessageVideoRecord, NotOnCard | 'description'>,
): VideoCard {
  return {
    id: record.id,
    videoId: record.videoId,
    title: record.title,
    channel: record.channel,
    durationSec: record.durationSec,
    thumbnailUrl: record.thumbnailUrl,
    hasCaptions: record.hasCaptions,
    followedUp: record.followedUpAt !== null,
  };
}

/**
 * A saved picture as the page gets it. An upload keeps nothing about the photo, so its card is only the
 * mark that it was there (FR-026, FR-029).
 */
export function toImageCard(record: MessageImageRecord): ImageCard | null {
  if (record.kind === 'upload') return { id: record.id, kind: 'upload', kept: false };
  return toStockImageCard(record);
}

/**
 * A stock photo as the page gets it, saved or just found: never the use-report address (data-model.md).
 * One whose columns the database would not allow is left out rather than shown half.
 */
export function toStockImageCard(
  record: Omit<MessageImageRecord, NotOnCard | 'kind' | 'providerImageId' | 'reportUrl'>,
): StockImageCard | null {
  const stock = StockImageCard.safeParse({
    id: record.id,
    kind: 'stock',
    provider: record.provider,
    url: record.url,
    thumbUrl: record.thumbUrl,
    width: record.width,
    height: record.height,
    alt: record.alt,
    photographer: record.photographer,
    photographerUrl: record.photographerUrl,
    pageUrl: record.pageUrl,
    subject: record.subject,
    kept: true,
  });
  return stock.success ? stock.data : null;
}

/** The cards under one message. */
export interface MessageCards {
  mistakes?: readonly MistakeRecord[];
  videos?: readonly MessageVideoRecord[];
  images?: readonly MessageImageRecord[];
}

export function toMessage(
  record: MessageRecord,
  now: Date,
  { mistakes = [], videos = [], images = [] }: MessageCards = {},
): Message {
  return {
    id: record.id,
    seq: record.seq,
    author: record.author,
    content: record.content,
    state: record.state,
    createdAt: record.createdAt.toISOString(),
    hasRecording:
      record.audioKey !== null && now.getTime() - record.createdAt.getTime() < RECORDING_TTL_MS,
    audioDurationMs: record.audioDurationMs,
    corrections: mistakes.map((card) => toCorrection(card, record.content)),
    videos: videos.map(toVideoCard),
    videoOffer: record.videoOfferTopic,
    images: [...images]
      .sort((a, b) => a.position - b.position)
      .flatMap((row) => toImageCard(row) ?? []),
    // Feature 007: the step of an Image talk reply, as it was when the reply was written.
    imageStep: record.imageStep,
  };
}

export function toSummary(session: SessionRecord, usedWordCount = 0): SessionSummary {
  const targetWords = session.topicSnapshot
    ? { used: usedWordCount, total: session.topicSnapshot.targetWords.length }
    : null;
  return {
    id: session.id,
    mode: session.mode,
    status: session.status,
    cefrLevel: session.cefrLevel,
    startedAt: session.startedAt.toISOString(),
    endedAt: session.endedAt?.toISOString() ?? null,
    durationSec: session.durationSec,
    turnCount: session.turnCount,
    // Feature 005: filled for topic conversations; free talk has none.
    topicTitle: session.topicSnapshot?.title ?? null,
    topicKind: session.topicSnapshot?.kind ?? null,
    targetWords,
    // Feature 007: the theme of an Image talk; null for every other mode.
    imageTheme: session.imageTheme,
    ...planSummary(session),
  };
}

/** Feature 009: the chosen length and the partner's role (null before the guided session). */
function planSummary({ plan }: SessionRecord): Pick<SessionSummary, 'lengthMin' | 'role'> {
  return { lengthMin: plan?.lengthMin ?? null, role: plan?.partnerRole ?? null };
}

/** What was said in a session, with the cards of each message by its id. */
export interface SessionContent {
  messages?: readonly MessageRecord[];
  wordUses?: readonly WordUseRecord[];
  mistakes?: ReadonlyMap<string, MistakeRecord[]>;
  videos?: ReadonlyMap<string, MessageVideoRecord[]>;
  images?: ReadonlyMap<string, MessageImageRecord[]>;
}

export function toDetail(
  session: SessionRecord,
  now: Date,
  { messages = [], wordUses = [], mistakes, videos, images }: SessionContent = {},
): SessionDetail {
  return {
    ...toSummary(session, wordUses.length),
    messages: messages.map((message) =>
      toMessage(message, now, {
        mistakes: mistakes?.get(message.id),
        videos: videos?.get(message.id),
        images: images?.get(message.id),
      }),
    ),
    topic: session.topicSnapshot,
    usedWords: wordUses.map(({ word, messageId }) => ({ word, messageId })),
    // Feature 009: the guided plan with the deadline and the host turn due at `now`; null before it.
    plan: toSessionPlan(session, now),
  };
}

/** The finished report as the page gets it; the table and the points are counted from the review items. */
export function toSessionReport(report: SessionReportRecord): SessionReportPayload {
  const table = reviewTable(report.reviewItems);
  return {
    sessionId: report.sessionId,
    status: report.status === 'short' ? 'short' : 'ready',
    summary: report.summary,
    corrections: report.corrections,
    vocabulary: report.vocabulary,
    goodPhrases: report.goodPhrases,
    reviewItems: report.reviewItems,
    reviewTable: table,
    pointsToPractise: pointsToPractise(table),
    practiceMinutes: report.practiceMinutes,
    practice: report.practice,
    goalResults: report.goalResults,
    wordsPerMinute: report.wordsPerMinute,
    fillerCount: report.fillerCount,
    avgTurnWords: report.avgTurnWords,
    avgPronunciationScore: report.avgPronunciationScore,
    analysedRecentOnly: report.analysedRecentOnly,
    createdAt: report.createdAt.toISOString(),
  };
}
