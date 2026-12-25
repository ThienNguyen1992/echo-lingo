import type {
  CefrLevel,
  ConversationMode,
  CorrectionMode,
  ImageProvider,
  ImageStep,
  ImageStoredTheme,
  MessageAuthor,
  MessageErrorCode,
  McStage,
  MessageState,
  MistakeCategory,
  MistakeKind,
  GoalResult,
  PartnerRole,
  ReportFailureKind,
  ReportPractice,
  ReviewItem,
  SessionLengthMin,
  SessionStatus,
  SttWord,
  TargetWord,
  TopicCategory,
  TopicKind,
  TopicLevel,
  TopicScenario,
  TopicSnapshot,
  WeaknessKey,
} from '@echo-lingo/contracts';

/**
 * Rows of conversation_db as the rest of conversation-svc sees them (data-model.md). Plain data
 * with the shared contract types, so services never import the generated Prisma types.
 */

export interface SessionRecord {
  id: string;
  userId: string;
  mode: ConversationMode;
  status: SessionStatus;
  cefrLevel: CefrLevel;
  promptVersion: string;
  startedAt: Date;
  endedAt: Date | null;
  durationSec: number | null;
  turnCount: number;
  /** Feature 005 (data-model.md sessions.topic_id): null for free talk or once the topic is gone. */
  topicId: string | null;
  /** Feature 005 (data-model.md sessions.topic_snapshot): the topic as the session started it. */
  topicSnapshot: TopicSnapshot | null;
  /** Feature 007 (data-model.md sessions.image_theme): the theme of an Image talk; null for every other mode. */
  imageTheme: ImageStoredTheme | null;
  /** Feature 009 (data-model.md sessions): the guided plan; null for a session from before it. */
  plan: SessionPlanRecord | null;
  /** Feature 014 (data-model.md sessions.weakness_focus): 1–2 targeted weakness keys; null elsewhere. */
  weaknessFocus: WeaknessKey[] | null;
}

/**
 * Feature 009: the plan columns of a session (data-model.md `Session.length_min`, `partner_role`,
 * `mc_stage`, `mc_stage_turns`, `mc_stage_started_at`, `warmup_skipped`).
 */
export interface SessionPlanRecord {
  lengthMin: SessionLengthMin;
  partnerRole: PartnerRole;
  stage: McStage;
  /** Replies stored as complete in the current stage. */
  stageTurns: number;
  stageStartedAt: Date;
  warmupSkipped: boolean;
}

/** Feature 005 data-model.md topics: a ready-made (library) or own role-play topic. */
export interface TopicRecord {
  id: string;
  kind: TopicKind;
  /** Library only. */
  slug: string | null;
  /** Own topics only. */
  ownerId: string | null;
  title: string;
  summaryVi: string;
  category: TopicCategory;
  level: TopicLevel;
  scenario: TopicScenario;
  targetWords: TargetWord[];
  /** Own topics only: what the learner typed. Never logged. */
  request: string | null;
  /** Library only: hash of the preset file. */
  contentHash: string | null;
  createdAt: Date;
  updatedAt: Date;
}

/** Feature 005 data-model.md target_word_uses: the first use of a target word in a session. */
export interface WordUseRecord {
  sessionId: string;
  word: string;
  messageId: string;
  usedAt: Date;
}

export interface MessageRecord {
  id: string;
  sessionId: string;
  seq: number;
  author: MessageAuthor;
  content: string;
  state: MessageState;
  errorCode: MessageErrorCode | null;
  createdAt: Date;
  /** Feature 004 (data-model.md Message.audio_key): MinIO key of the learner's recording, when kept. */
  audioKey: string | null;
  /** Feature 004 (data-model.md Message.audio_duration_ms): length of the speech; null when typed. */
  audioDurationMs: number | null;
  /** Feature 004 (data-model.md Message.words): recognised words with times; null when typed. */
  words: SttWord[] | null;
  /** Feature 006 (data-model.md messages.video_offer_topic): the topic of the video this partner message offered. */
  videoOfferTopic: string | null;
  /** Feature 007 (data-model.md messages.image_step): the Image talk step of this partner message, 1–4. */
  imageStep: ImageStep | null;
}

/** Feature 012 data-model.md mistakes: one problem found in one learner message. Never logged. */
export interface MistakeRecord {
  id: string;
  sessionId: string;
  messageId: string;
  /** Order inside the message, from 0. */
  position: number;
  kind: MistakeKind;
  category: MistakeCategory;
  changesMeaning: boolean;
  wrong: string;
  corrected: string;
  natural: string;
  explanationVi: string;
  /** The correction mode in force when the message was sent. */
  mode: CorrectionMode;
  cardShown: boolean;
  /** Feature 016: name of the broken rule; null on older mistakes and when the model gave none. */
  rule?: string | null;
  /** Feature 016: the learner's earlier mistake with the same rule. */
  similarMistakeId?: string | null;
  similarMistake?: SimilarMistake | null;
  dismissedAt: Date | null;
  createdAt: Date;
}

/** Feature 016: what a card needs of an earlier mistake; the sentence is the saved message (SC-011). */
export interface SimilarMistake {
  id: string;
  corrected: string;
  dismissedAt: Date | null;
  createdAt: Date;
  message: { content: string };
}

/** Feature 006 data-model.md message_videos: one video card under one partner message. */
export interface MessageVideoRecord {
  id: string;
  messageId: string;
  /** Order of the card under the message: 0, 1 or 2. */
  position: number;
  videoId: string;
  title: string;
  channel: string;
  durationSec: number;
  thumbnailUrl: string;
  hasCaptions: boolean;
  /** Used only for the follow-up question; never sent to the page. */
  description: string;
  /** When the follow-up question of this card was made; null until then. */
  followedUpAt: Date | null;
  createdAt: Date;
}

/**
 * Feature 007 data-model.md message_images: one picture under one message. A `stock` row holds
 * the whole photo's description; an `upload` row holds nothing about the photo (SD-15) and only
 * says that one existed, so every other field is null.
 */
export interface MessageImageRecord {
  id: string;
  messageId: string;
  /** Order of the picture under the message: 0, 1 or 2. */
  position: number;
  kind: 'stock' | 'upload';
  provider: ImageProvider | null;
  providerImageId: string | null;
  url: string | null;
  thumbUrl: string | null;
  width: number | null;
  height: number | null;
  alt: string | null;
  photographer: string | null;
  photographerUrl: string | null;
  pageUrl: string | null;
  subject: string | null;
  /** Unsplash's use-report address; never sent to the page. */
  reportUrl: string | null;
  createdAt: Date;
}

/** Feature 010 (FB-01): readiness state of a post-session feedback report. */
export type SessionReportStatus = 'pending' | 'ready' | 'short' | 'unavailable';

/** Feature 010 (FB-04): one mistake summary entry in a post-session report. */
export interface ReportCorrectionItem {
  original: string;
  corrected: string;
  explanationVi: string;
  type: MistakeKind;
  /** Feature 010 report v2: reports stored before it have none and read as `other`. */
  category: MistakeCategory;
}

/** Feature 010 (FB-04): one useful word or phrase extracted for the session report. */
export interface ReportVocabularyItem {
  phrase: string;
  meaningVi: string;
  example: string;
}

/** Feature 010 report v2: a natural phrase the partner used. */
export interface ReportGoodPhraseItem {
  phrase: string;
  meaningVi: string;
}

/**
 * Feature 010 (FB-01) session_reports: asynchronous report produced once when a session ends.
 */
export interface SessionReportRecord {
  id: string;
  sessionId: string;
  status: SessionReportStatus;
  summary: string;
  corrections: ReportCorrectionItem[];
  vocabulary: ReportVocabularyItem[];
  /** Feature 010 report v2: natural phrases the partner used. */
  goodPhrases: ReportGoodPhraseItem[];
  /** Feature 010 report v2: what is worth reviewing, in the stable form of feature 011. */
  reviewItems: ReviewItem[];
  /** Whole minutes of the session. */
  practiceMinutes: number;
  /** Feature 010 practice: the two exercises, null when not made or the report is `short`. */
  practice: ReportPractice | null;
  /** Feature 010 practice: one result per goal of a learner-made topic, null otherwise. */
  goalResults: GoalResult[] | null;
  /** Presses of "Try again" so far, 0 to 3 (data-model.md SessionReport.retry_count). */
  retryCount: number;
  /** Why the report is `unavailable`; null otherwise (data-model.md SessionReport.failure_kind). */
  failureKind: ReportFailureKind | null;
  /** Null when the session has no spoken turns with duration (typing-only). */
  wordsPerMinute: number | null;
  fillerCount: number;
  avgTurnWords: number;
  avgPronunciationScore: number | null;
  /** True when only the latest 60 usable turns were sent to `report-analysis`. */
  analysedRecentOnly: boolean;
  createdAt: Date;
}
