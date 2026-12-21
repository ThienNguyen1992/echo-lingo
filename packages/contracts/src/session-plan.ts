import { z } from 'zod';

import { Uuid } from './common.js';
import { TargetWordCount } from './topics.js';

/**
 * The plan of a guided session (feature 009, specs/009-avatar-virtual-mc/data-model.md): the chosen
 * length, the partner's role and the stage the host is in. The service decides every change from
 * its own clock and the learner's buttons, never from model text or learner text.
 */

/** data-model.md Session.length_min: the lengths a learner can choose, in minutes. */
export const SESSION_LENGTHS_MIN = [5, 10, 15] as const;
export const SessionLengthMin = z.union([z.literal(5), z.literal(10), z.literal(15)]);
export type SessionLengthMin = z.infer<typeof SessionLengthMin>;
export const DEFAULT_SESSION_LENGTH_MIN: SessionLengthMin = 10;

/** data-model.md Session.mc_stage, in the order a session passes through them. */
export const MC_STAGES = ['greeting', 'warmup', 'main', 'feedback', 'closing'] as const;
export const McStage = z.enum(MC_STAGES);
export type McStage = z.infer<typeof McStage>;

/** data-model.md Session.partner_role: fixed for the whole session. */
export const PARTNER_ROLES = ['tutor', 'partner', 'interviewer'] as const;
export const PartnerRole = z.enum(PARTNER_ROLES);
export type PartnerRole = z.infer<typeof PartnerRole>;

/** The last minute of the chosen length is kept for feedback and closing (research R2). */
export const MC_WRAP_UP_RESERVE_SEC = 60;
/** Partner replies in the warm-up before the main stage starts (research R1). */
export const MC_WARMUP_REPLIES = 2;
/** FR-008: the feedback names at most this many of the learner's real mistakes. */
export const MC_FEEDBACK_MAX_MISTAKES = 3;

/** Which host turn the service would accept now (data-model.md "Derived"); null = none is due. */
export const McHostTurn = z.enum(['feedback', 'closing']);
export type McHostTurn = z.infer<typeof McHostTurn>;

/** The plan as the page sees it. Times are ISO strings from the service's clock. */
export const SessionPlan = z.object({
  lengthMin: SessionLengthMin,
  role: PartnerRole,
  stage: McStage,
  /** Position of `stage` in MC_STAGES (0–4), for the five-step bar. */
  stageIndex: z.int().min(0).max(4),
  /** Replies stored as complete while in this stage. */
  stageTurns: z.int().min(0),
  stageStartedAt: z.iso.datetime(),
  startedAt: z.iso.datetime(),
  /** `startedAt` plus the chosen length: the countdown runs to this time. */
  endsAt: z.iso.datetime(),
  warmupSkipped: z.boolean(),
  hostTurnDue: McHostTurn.nullable(),
  /** The corrected sentence to practise next (closing stage and after); null before or without one. */
  practice: z.object({ text: z.string().min(1).max(500) }).nullable(),
});
export type SessionPlan = z.infer<typeof SessionPlan>;

/** Socket `mc:state`: the plan plus the service's clock, so the page can correct its own. */
export const McStateEvent = z.object({
  sessionId: Uuid,
  plan: SessionPlan,
  serverNow: z.iso.datetime(),
});
export type McStateEvent = z.infer<typeof McStateEvent>;

/** Socket `mc:advance` from the page. */
export const MC_ADVANCE_ACTIONS = ['skip_warmup', 'host_turn'] as const;
export const McAdvanceRequest = z.object({
  sessionId: Uuid,
  action: z.enum(MC_ADVANCE_ACTIONS),
  /** A host turn: speak the reply aloud (default true), like `voice` of `turn:text`. */
  voice: z.boolean().optional(),
});
export type McAdvanceRequest = z.infer<typeof McAdvanceRequest>;

/** Turn stream event `mc`: the plan after the turn (the gateway adds the session id). */
export const McStreamEvent = z.object({ plan: SessionPlan, serverNow: z.iso.datetime() });
export type McStreamEvent = z.infer<typeof McStreamEvent>;

/** Turn stream event `ended`: the closing reply ended the session. */
export const McEndedEvent = z.object({
  durationSec: z.int().min(0),
  turnCount: z.int().min(0),
  /** Target words used out of the total (null for free talk), as `session:ended` carries it. */
  targetWords: TargetWordCount.nullable().default(null),
});
export type McEndedEvent = z.infer<typeof McEndedEvent>;

/** Internal `POST /sessions/:id/turns/host` body: speak the reply aloud (default true). */
export const HostTurnRequest = z.object({ voice: z.boolean().optional() });
export type HostTurnRequest = z.infer<typeof HostTurnRequest>;

/** `POST /sessions/:id/mc/skip-warmup` answer. */
export const SkipWarmupResult = z.object({ plan: SessionPlan });
export type SkipWarmupResult = z.infer<typeof SkipWarmupResult>;
