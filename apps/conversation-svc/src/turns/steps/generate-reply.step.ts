import { randomUUID } from 'node:crypto';

import type { McStage } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';

import { isMostlyVietnamese } from '../../common/vietnamese';
import { dictionaryNote } from '../../explanations/dictionary-note';
import { explainsSomething } from '../../explanations/explanation-checker';
import { ImageFinder } from '../../images/image-finder';
import { NO_IMAGE_STATE } from '../../images/image-state';
import type { ImageState } from '../../images/image-state';
import { PictureLoader } from '../../images/picture-loader';
import type { LoadedPictures, PictureToLoad } from '../../images/picture-loader';
import { HOST_TURN_MARK } from '../../llm/fake-tools';
import { LlmProvider } from '../../llm/llm-provider';
import type { LlmEvent, LlmRequest, LlmToolCall } from '../../llm/llm-provider';
import { ConversationModeRegistry } from '../../modes/mode.registry';
import { PromptBuilder } from '../../prompts/prompt-builder';
import { PromptBundle } from '../../prompts/prompt-bundle';
import { asksAboutSelf, toldNote } from '../../prompts/told-note';
import { turnNote } from '../../prompts/turn-note';
import { toStockImageCard, toVideoCard } from '../../sessions/session-view';
import type { ShownPicture } from '../../tools/conversation-tool';
import { ConversationToolRegistry } from '../../tools/tool-registry';
import { NO_VIDEO_STATE } from '../../videos/video-state';
import { learnerState } from '../moves/learner-state';
import { CHAT, chooseMove, TOLD, VIETNAMESE } from '../moves/talk-moves';
import type { TalkMove } from '../moves/talk-moves';
import { TurnStep } from '../turn-step';
import type { TurnContext, TurnImage } from '../turn-step';

import { withoutLastQuestion } from './without-last-question';

/** After a complete reply, a second answer of fewer words is a stray token of the model ("opos!"). */
const MIN_WORDS_AFTER_TOOL = 3;
/** A note makes a small model talk about the picture instead of calling the tool that shows it. */
const WANTS_MEDIA =
  /\b(pictures?|photos?|images?|videos?|clips?|show me)\b|(xem|tấm|bức|hình) (ảnh|hình)/i;
/** The greeting, the feedback and the goodbye of a guided talk have a fixed shape. */
const STAGES_WITH_MOVES: readonly McStage[] = ['warmup', 'main'];

/**
 * Asks the partner for its reply with the session's frozen level and the mode's instructions,
 * passing each piece of text on as a `delta`. A failure before any text is thrown (the stream
 * ends with `error`); after some text it is kept in `context.failure` so the next step stores the
 * text as `stopped`. An abort ends the stream early the same way (FR-007, FR-008).
 *
 * Feature 006: the video tools are declared on the request. When the model calls one, the tool
 * runs (at most one round); `offer_video` ends the model's work once it has written its question, `suggest_youtube_video` shows the
 * cards (event `videos`) and then the model writes one line about the result on the same stream.
 *
 * Feature 007: `show_image` is declared too, and the partner looks at the pictures in front of the
 * learner (research R5): the current ones ride on every request, the ones just found ride on the
 * second request, so its line matches what the page shows. A picture whose bytes cannot be had is
 * still shown; the model is told it cannot see it and must not describe it.
 *
 * A note under the learner's message says how to speak at their level and, in a free talk, what this one
 * reply does (`talk-moves.ts`, by how the learner is doing), so that the partner does not answer everything
 * with praise and a question.
 */
@Injectable()
export class GenerateReplyStep extends TurnStep {
  readonly name = 'generate-reply';

  constructor(
    private readonly llm: LlmProvider,
    private readonly modes: ConversationModeRegistry,
    private readonly bundle: PromptBundle,
    private readonly tools: ConversationToolRegistry,
    private readonly pictures: PictureLoader,
    private readonly finder: ImageFinder,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    try {
      const move = this.move(context);
      const request = await this.request(context, move);
      const events = this.llm.streamChat(request, context.signal);
      const call = await this.relay(
        move?.noQuestion ? withoutLastQuestion(events) : events,
        context,
      );
      if (call) await this.toolRound(request, call, context);
    } catch (error) {
      if (context.signal.aborted) return next();
      if (!context.replyText.trim()) throw error;
      context.failure = error;
    }
    await next();
  }

  /**
   * What this reply does; null for a reply without a note: the learner is silent, asks about a
   * word or wants to see something, and those replies have rules of their own.
   */
  private move(context: TurnContext): TalkMove | null {
    const { hostTurn, input, history, session } = context;
    if (hostTurn || WANTS_MEDIA.test(input)) return null;
    if (isMostlyVietnamese(input)) return VIETNAMESE;
    if (explainsSomething(input, '')) return null;
    if (asksAboutSelf(input)) return TOLD;
    if (isBusy(context) || !this.modes.get(session.mode).variesReplies) return CHAT;
    const before = history.findLast((turn) => turn.role === 'learner')?.text;
    return chooseMove(learnerState(session.cefrLevel, input, before), context.turnCount);
  }

  private async request(context: TurnContext, move: TalkMove | null): Promise<LlmRequest> {
    const { session } = context;
    const videoState = context.videoState ?? NO_VIDEO_STATE;
    const imageState = context.imageState ?? NO_IMAGE_STATE;
    const looked = await this.pictures.load(session.id, toLoad(imageState), context.signal);
    const systemInstruction = PromptBuilder.standard(this.bundle, {
      mode: this.modes.get(session.mode),
      context: {
        level: session.cefrLevel,
        topic: session.topicSnapshot,
        unusedWords: context.unusedWords,
        imageStep: context.imageStep,
        hasPicture: imageState.current.length > 0 || imageState.upload !== null,
        memories: context.memories,
        reviewWords: context.reviewWords,
      },
      videos: videoState,
      images: { state: imageState, cannotSee: !looked.complete },
      stage: context.stage,
    });
    const note = move && this.note(context, move);
    return {
      purpose: 'reply',
      systemInstruction,
      history: [...context.history, { role: 'learner', text: learnerLine(context) }],
      ...(note ? { turnNote: note } : {}),
      tools: this.tools.declarations(),
      ...(looked.pictures.length > 0 ? { pictures: looked.pictures } : {}),
    };
  }

  /** What is said under the learner's message about this one reply. */
  private note({ input, history, session }: TurnContext, move: TalkMove): string {
    if (move === TOLD) return toldNote(this.bundle, history);
    const entry = move === VIETNAMESE ? dictionaryNote(this.bundle, input) : undefined;
    const lastReply = history.findLast((turn) => turn.role === 'partner')?.text;
    return entry ?? turnNote(this.bundle, session.cefrLevel, move.name, lastReply);
  }

  /**
   * Streams one model answer into the reply; returns the tool the model called, if any. A second answer
   * after a complete reply is held back until it has `MIN_WORDS_AFTER_TOOL` words, and dropped when it
   * never gets there.
   */
  private async relay(
    events: AsyncIterable<LlmEvent>,
    context: TurnContext,
  ): Promise<LlmToolCall | undefined> {
    let called: LlmToolCall | undefined;
    let held = '';
    let passing = !context.replyText.trim();
    for await (const event of events) {
      if (context.signal.aborted) continue;
      if (event.type === 'tool_call') called ??= event.call;
      if (event.type !== 'text') continue;
      held += event.text;
      if (!passing) {
        if (held.trim().split(/\s+/).length < MIN_WORDS_AFTER_TOOL) continue;
        passing = true;
        // Gemini sometimes leaks the name of its thinking channel here ("thought\nIt looks …").
        held = ` ${held.replace(/^\s*thought\n/, '').trimStart()}`;
      }
      context.replyText += held;
      context.emit.delta(held);
      held = '';
    }
    return called;
  }

  private async toolRound(
    request: LlmRequest,
    call: LlmToolCall,
    context: TurnContext,
  ): Promise<void> {
    if (context.signal.aborted) return;
    const outcome = await this.runTool(call, context);
    if (outcome.offerTopic) context.offerTopic = outcome.offerTopic;
    if (outcome.videos?.length) this.showVideos(outcome.videos, context);
    const shown = outcome.pictures?.length
      ? await this.showImages(outcome.pictures, context)
      : null;
    // A real model may call `offer_video` before writing a word: it still owes the learner its line.
    const answered = !outcome.continueWithResult && context.replyText.trim() !== '';
    if (answered || context.signal.aborted) return;
    // The model sees the result (and the new pictures) and writes its line; a second call in that
    // answer is not run.
    const second = secondRequest(request, call, withSight(outcome.result, shown), shown);
    await this.relay(this.llm.streamChat(second, context.signal), context);
  }

  private runTool(
    call: LlmToolCall,
    context: TurnContext,
  ): ReturnType<ConversationToolRegistry['run']> {
    return this.tools.run(call, {
      userId: context.session.userId,
      level: context.session.cefrLevel,
      signal: context.signal,
      pendingOfferTopic: context.videoState?.pendingOffer ?? null,
      learnerText: context.input,
      sessionId: context.session.id,
      images: context.imageState ?? NO_IMAGE_STATE,
    });
  }

  /**
   * The cards go to the page now, before the model's line about them (contracts §3); Unsplash is told
   * the photos were shown. Returns what the model gets to look at.
   */
  private async showImages(found: ShownPicture[], context: TurnContext): Promise<LoadedPictures> {
    if (found.length === 0) return { pictures: [], complete: true };
    const shown: TurnImage[] = found.map(({ subject, photo }) => ({
      id: randomUUID(),
      subject,
      photo,
    }));
    context.images = shown;
    context.emit.images({
      cards: shown.flatMap(
        ({ id, subject, photo }) => toStockImageCard({ ...photo, id, subject }) ?? [],
      ),
    });
    for (const { photo } of shown) {
      if (photo.reportUrl) void this.finder.report(photo.reportUrl).catch(() => undefined);
    }
    return this.pictures.load(
      context.session.id,
      shown.map(({ id, photo, subject }) => ({ id, url: photo.url, subject })),
      context.signal,
    );
  }

  /** The cards go to the page now, before the model's line about them (contracts §3). */
  private showVideos(
    found: NonNullable<Awaited<ReturnType<ConversationToolRegistry['run']>>['videos']>,
    context: TurnContext,
  ): void {
    context.videos = found.map((video) => ({ id: randomUUID(), video }));
    context.emit.videos({
      cards: context.videos.map(({ id, video }) =>
        toVideoCard({ ...video, id, followedUpAt: null }),
      ),
    });
  }
}

/** The talk is about something else now: a fixed stage, a picture just shown, an offered video. */
function isBusy({ stage, imageState, videoState }: TurnContext): boolean {
  if (stage && !STAGES_WITH_MOVES.includes(stage.stage)) return true;
  return Boolean(imageState?.shownRecently || imageState?.upload || videoState?.pendingOffer);
}

/**
 * The last line of the history. A host turn has no learner message (the learner stayed silent), so a
 * bracketed note stands in for it, like the follow-up after a video does.
 */
function learnerLine(context: TurnContext): string {
  return context.hostTurn
    ? `[The learner ${HOST_TURN_MARK}. Speak now, as the stage instructions say.]`
    : context.input;
}

/** What the model is told about the new photos: when it could not get them, it must not describe them. */
function withSight(
  result: Record<string, unknown>,
  shown: LoadedPictures | null,
): Record<string, unknown> {
  if (!shown || shown.complete) return result;
  return {
    ...result,
    cannot_see:
      'You cannot see these photos. Do not say what is in them; talk about their subjects only.',
  };
}

/** The request that follows a tool: the result, and only the pictures that tool just found. */
function secondRequest(
  request: LlmRequest,
  call: LlmToolCall,
  result: Record<string, unknown>,
  shown: LoadedPictures | null,
): LlmRequest {
  const next: LlmRequest = { ...request, toolResult: { call, result } };
  if (shown) next.pictures = shown.pictures;
  if (!next.pictures?.length) delete next.pictures;
  delete next.turnNote; // the line about a result is short
  return next;
}

/**
 * The pictures the partner looks at: the learner's own photo when it is the newest, else the stock pictures
 * of the newest reply that showed some (research R5). The own photo has no address; the memory has it or not.
 */
function toLoad(state: ImageState): PictureToLoad[] {
  if (state.upload) return [{ id: state.upload.id, url: null, subject: null, own: true }];
  return state.current.flatMap((row) =>
    row.url ? [{ id: row.id, url: row.url, subject: row.subject }] : [],
  );
}
