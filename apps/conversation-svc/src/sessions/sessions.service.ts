import {
  createEnvelope,
  ERROR_CODES,
  REPORT_RETRY_LIMIT,
  ROUTING_KEYS,
  SESSION_PAGE_SIZE,
  Uuid,
} from '@echo-lingo/contracts';
import type {
  CreateSessionRequest,
  ImageStoredTheme,
  ImageThemeChoice,
  ReportRetryAccepted,
  SessionDetail,
  SessionPage,
  SessionSummary,
  UnavailableSessionReport,
} from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable, Logger } from '@nestjs/common';

import { OutboxRelay } from '../events/outbox-relay';
import { ImageFinder } from '../images/image-finder';
import { FIRST_STEP } from '../images/image-step';
import { chooseTheme } from '../images/image-themes';
import { OpeningPictureFinder } from '../images/opening-picture';
import type { OpeningPicture } from '../images/opening-picture';
import { PictureMemory } from '../images/picture-memory';
import { LearnerProfileClient } from '../learners/learner-profile.client';
import { llmErrorCode } from '../llm/llm-error-code';
import { collectText, LlmError, LlmProvider } from '../llm/llm-provider';
import type { ConversationModeStrategy, ModeContext } from '../modes/conversation-mode.strategy';
import { ConversationModeRegistry } from '../modes/mode.registry';
import { MessageImageRepository } from '../persistence/message-image.repository';
import { MessageVideoRepository } from '../persistence/message-video.repository';
import { MessageRepository } from '../persistence/message.repository';
import { MistakeRepository } from '../persistence/mistake.repository';
import type { MessageImageRecord, SessionRecord, TopicRecord } from '../persistence/records';
import { SessionReportRepository } from '../persistence/session-report.repository';
import { SessionRepository } from '../persistence/session.repository';
import { PromptBuilder } from '../prompts/prompt-builder';
import { PromptBundle } from '../prompts/prompt-bundle';
import type { SessionReportPayload } from '../reports/report-schema';
import { toSnapshot } from '../topics/topic-view';
import { TopicsService } from '../topics/topics.service';
import { WordUseRepository } from '../vocabulary/word-use.repository';

import { toDetail, toSessionReport, toSummary } from './session-view';

/** FR-001: time the partner has to write the opener before the session starts without one. */
export const OPENER_BUDGET_MS = 15_000;

/** Starting and reading conversations (contracts/conversation-api.md "REST"). */
@Injectable()
export class SessionsService {
  private readonly logger = new Logger(SessionsService.name);

  constructor(
    private readonly sessions: SessionRepository,
    private readonly messages: MessageRepository,
    private readonly modes: ConversationModeRegistry,
    private readonly learners: LearnerProfileClient,
    private readonly bundle: PromptBundle,
    private readonly llm: LlmProvider,
    private readonly relay: OutboxRelay,
    private readonly topics: TopicsService,
    private readonly wordUses: WordUseRepository,
    private readonly mistakes: MistakeRepository,
    private readonly videoCards: MessageVideoRepository,
    private readonly imageCards: MessageImageRepository,
    private readonly openings: OpeningPictureFinder,
    private readonly finder: ImageFinder,
    private readonly pictures: PictureMemory,
    private readonly reports: SessionReportRepository,
  ) {}

  /**
   * Freezes the learner's level and the prompt version on the session (and, for a topic, a copy of
   * the topic), then asks the partner for the opener (Message seq 1). If the model fails, the
   * session still starts and the answer carries `openerError`; the learner can write first.
   */
  async create(userId: string, request: CreateSessionRequest): Promise<SessionDetail> {
    const strategy = this.modes.get(request.mode);
    const level = await this.learners.level(userId);
    const topic = 'topicId' in request ? await this.topicFor(userId, request) : null;
    const imageTheme = 'theme' in request ? await this.themeOf(userId, request.theme) : null;
    const session = await this.sessions.create({
      userId,
      mode: request.mode,
      cefrLevel: level,
      promptVersion: this.bundle.versionFor(request.mode),
      ...(topic ? { topicId: topic.id, topicSnapshot: toSnapshot(topic) } : {}),
      ...(imageTheme ? { imageTheme } : {}),
    });
    // Feature 007 (research R9): a mode that opens with a picture gets one the server chose.
    const wantsPicture = strategy.opensWithPicture && imageTheme !== null && imageTheme !== 'own';
    const opening = wantsPicture ? await this.openings.find(session.id, userId, imageTheme) : null;
    return this.writeOpener(session, strategy, openerContext(session, strategy, opening), opening);
  }

  /** Asks the partner for the opener and stores it; a model failure still starts the session (FR-001). */
  private async writeOpener(
    session: SessionRecord,
    strategy: ConversationModeStrategy,
    context: ModeContext,
    opening: OpeningPicture | null,
  ): Promise<SessionDetail> {
    const signal = AbortSignal.timeout(OPENER_BUDGET_MS);
    try {
      const text = await collectText(
        this.llm.streamChat(
          {
            purpose: 'opener',
            systemInstruction: PromptBuilder.standard(
              this.bundle,
              session.cefrLevel,
              strategy,
              context,
            ),
            history: [],
            instruction: strategy.openingInstruction(context),
            ...(opening ? { pictures: opening.pictures } : {}),
          },
          signal,
        ),
      );
      if (signal.aborted || !text) throw new LlmError('unavailable', 'opener timed out or empty');
      const opener = await this.messages.append(session.id, {
        author: 'partner',
        content: text,
        state: 'complete',
        imageStep: strategy.usesImageSteps ? 1 : null,
      });
      const images = opening ? await this.saveOpening(opener.id, opening) : new Map();
      return toDetail(session, [opener], [], new Map(), new Map(), images);
    } catch (error) {
      const code = llmErrorCode(error);
      this.logger.warn(`opener failed for session ${session.id}: ${code}`);
      return { ...toDetail(session, []), openerError: code };
    }
  }

  /** What the learner chose becomes the theme saved on the session; a surprise avoids the last one (R9). */
  private async themeOf(userId: string, choice: ImageThemeChoice): Promise<ImageStoredTheme> {
    return chooseTheme(
      choice,
      choice === 'surprise' ? await this.sessions.lastImageTheme(userId) : null,
    );
  }

  /** The opening photo is saved under the opener with the id its bytes were kept under, and Unsplash is told. */
  private async saveOpening(
    messageId: string,
    { id, subject, photo }: OpeningPicture,
  ): Promise<Map<string, MessageImageRecord[]>> {
    const saved = await this.imageCards.saveAll([
      {
        kind: 'stock',
        id,
        messageId,
        position: 0,
        provider: photo.provider,
        providerImageId: photo.imageId,
        url: photo.url,
        thumbUrl: photo.thumbUrl,
        width: photo.width,
        height: photo.height,
        alt: photo.alt,
        photographer: photo.photographer,
        photographerUrl: photo.photographerUrl,
        pageUrl: photo.pageUrl,
        subject,
        reportUrl: photo.reportUrl ?? null,
      },
    ]);
    if (photo.reportUrl) void this.finder.report(photo.reportUrl).catch(() => undefined);
    return new Map([[messageId, saved]]);
  }

  /** The visible topic of a topic request; its kind must fit the mode (library ⇔ `topic`). */
  private async topicFor(
    userId: string,
    request: Extract<CreateSessionRequest, { topicId: string }>,
  ): Promise<TopicRecord> {
    const topic = await this.topics.requireVisible(userId, request.topicId);
    const expected = request.mode === 'topic' ? 'library' : 'own';
    if (topic.kind !== expected) {
      throw new ApiException(
        400,
        ERROR_CODES.VALIDATION_FAILED,
        `Mode "${request.mode}" needs a ${expected} topic`,
      );
    }
    return topic;
  }

  /** The learner's own conversations, newest first, 20 per page (FR-019). */
  async list(userId: string, page: number): Promise<SessionPage> {
    const { items, total } = await this.sessions.listOwned(userId, {
      skip: (page - 1) * SESSION_PAGE_SIZE,
      take: SESSION_PAGE_SIZE,
    });
    const topicIds = items.filter((s) => s.topicSnapshot !== null).map((s) => s.id);
    const counts = await this.wordUses.countBySessions(topicIds);
    return {
      items: items.map((s) => toSummary(s, counts.get(s.id) ?? 0)),
      page,
      pageSize: SESSION_PAGE_SIZE,
      total,
    };
  }

  async get(userId: string, id: string): Promise<SessionDetail> {
    const session = await this.requireOwned(userId, id);
    const [messages, uses] = await Promise.all([
      this.messages.listBySession(session.id),
      session.topicSnapshot ? this.wordUses.listBySession(session.id) : Promise.resolve([]),
    ]);
    // Feature 012: the cards shown for each learner message, so a reload still has them.
    const learnerIds = messages.filter((m) => m.author === 'learner').map((m) => m.id);
    const cards = await this.mistakes.cardsOfMessages(learnerIds);
    // Feature 006: the video cards of each partner message come back with the session.
    const partnerIds = messages.filter((m) => m.author === 'partner').map((m) => m.id);
    const videos = await this.videoCards.cardsOfMessages(partnerIds);
    // Feature 007: the pictures under each partner message, and the mark of a learner's own photo, come back too.
    const images = await this.imageCards.cardsOfMessages(messages.map((m) => m.id));
    return toDetail(session, messages, uses, cards, videos, images);
  }

  /**
   * Ends the learner's session once (FR-018): status, end time and duration are saved together
   * with the `session.ended` event (Transactional Outbox, R10), then the relay is kicked. Ending
   * an ended session returns the same summary and writes no second event.
   */
  async end(userId: string, id: string, requestId?: string): Promise<SessionSummary> {
    await this.requireOwned(userId, id);
    const endedAt = new Date();
    const result = await this.sessions.end(id, userId, endedAt, (session) => {
      const envelope = createEnvelope(
        ROUTING_KEYS.SESSION_ENDED,
        {
          userId: session.userId,
          sessionId: session.id,
          mode: session.mode,
          durationSec: session.durationSec ?? 0,
          turnCount: session.turnCount,
        },
        { requestId, occurredAt: endedAt },
      );
      return { eventId: envelope.eventId, type: envelope.type, envelope };
    });
    if (!result) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
    this.pictures.forgetSession(id); // a photo of the learner is kept for the conversation only (SD-15)
    if (result.ended) void this.relay.kick();
    const used = result.session.topicSnapshot
      ? ((await this.wordUses.countBySessions([result.session.id])).get(result.session.id) ?? 0)
      : 0;
    return toSummary(result.session, used);
  }

  /**
   * Reads the post-session report (FB-10): 202 when pending, 200 when ready, short or unavailable,
   * 409 if still open. A report that cannot be made ends as `unavailable` (FR-018), so a row that is
   * `pending` is always being worked on (also after "Try again", long after the end); only a
   * conversation with no row at all (older than reports) gives up after the wait.
   */
  async report(userId: string, id: string): Promise<ReportAnswer> {
    const session = await this.requireOwned(userId, id);
    if (session.status !== 'ended') {
      throw new ApiException(409, 'SESSION_NOT_ENDED', 'Conversation has not ended yet');
    }
    const found = await this.reports.findBySession(userId, id);
    if (found?.status === 'unavailable') {
      return {
        status: 200,
        body: {
          sessionId: id,
          status: 'unavailable',
          retriesLeft: REPORT_RETRY_LIMIT - found.retryCount,
        },
      };
    }
    if (!found) {
      if (reportWaitIsOver(session.endedAt)) {
        throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'No report for this conversation');
      }
      return { status: 202, body: { sessionId: id, status: 'pending' } };
    }
    if (found.status === 'pending')
      return { status: 202, body: { sessionId: id, status: 'pending' } };
    return { status: 200, body: toSessionReport(found) };
  }

  /**
   * "Try again" (FR-031): an `unavailable` report of this learner goes back to `pending` and a
   * `session.report_requested` event is written with it (Transactional Outbox). 404 when it is not
   * the learner's, 409 when the report is not `unavailable`, 429 when the 3 tries are used.
   */
  async retryReport(userId: string, id: string, requestId?: string): Promise<ReportRetryAccepted> {
    await this.requireOwned(userId, id);
    const result = await this.reports.requestRetry(userId, id, () => {
      const envelope = createEnvelope(
        ROUTING_KEYS.SESSION_REPORT_REQUESTED,
        { userId, sessionId: id },
        { requestId },
      );
      return { eventId: envelope.eventId, type: envelope.type, envelope };
    });
    switch (result.outcome) {
      case 'missing':
        throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'No report for this conversation');
      case 'not_unavailable':
        throw new ApiException(
          409,
          'REPORT_NOT_RETRYABLE',
          'This report does not need another try',
        );
      case 'limit':
        throw new ApiException(
          429,
          'REPORT_RETRY_LIMIT',
          'The report was tried the most times it can',
        );
      case 'accepted':
        void this.relay.kick();
        return { sessionId: id, status: 'pending', retriesLeft: result.retriesLeft };
    }
  }

  /** The learner's own session; a missing, foreign or malformed id is the same 404 (FR-024). */
  async requireOwned(userId: string, id: string): Promise<SessionRecord> {
    const session = Uuid.safeParse(id).success ? await this.sessions.findOwned(id, userId) : null;
    if (!session) throw new ApiException(404, ERROR_CODES.NOT_FOUND, 'Conversation not found');
    return session;
  }
}

/** How an Image talk opens: with the photo that was found, inviting the learner's own, or saying none was found. */
function openerKind(
  theme: ImageStoredTheme | null,
  opening: OpeningPicture | null,
): 'picture' | 'none' | 'own' {
  if (theme === 'own') return 'own';
  return opening ? 'picture' : 'none';
}

/** What the mode may use to write the opener: the level, the topic, and for a picture talk how it opens. */
function openerContext(
  session: SessionRecord,
  strategy: ConversationModeStrategy,
  opening: OpeningPicture | null,
): ModeContext {
  return {
    level: session.cefrLevel,
    topic: session.topicSnapshot,
    ...(strategy.opensWithPicture
      ? { opener: openerKind(session.imageTheme, opening), hasPicture: opening !== null }
      : {}),
    ...(strategy.usesImageSteps ? { imageStep: FIRST_STEP } : {}),
  };
}

/** How long after the end a missing report still counts as "being made" (the worker takes seconds). */
/** What `GET /sessions/:id/report` answers: 202 while being made, 200 for everything else. */
export type ReportAnswer =
  | { status: 202; body: { sessionId: string; status: 'pending' } }
  | { status: 200; body: SessionReportPayload | UnavailableSessionReport };

export const REPORT_WAIT_MS = 10 * 60_000;

function reportWaitIsOver(endedAt: Date | null, now = Date.now()): boolean {
  return endedAt !== null && now - endedAt.getTime() > REPORT_WAIT_MS;
}
