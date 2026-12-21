import { MC_STAGES } from '@echo-lingo/contracts';
import type { McHostTurn, McStage, PartnerRole, SessionPlan } from '@echo-lingo/contracts';

/** Feature 009: the words the learner reads for the five stages and the three roles. */
export const STAGE_LABELS: Readonly<Record<McStage, string>> = {
  greeting: 'Chào hỏi',
  warmup: 'Khởi động',
  main: 'Trò chuyện chính',
  feedback: 'Nhận xét',
  closing: 'Kết thúc',
};

export const ROLE_LABELS: Readonly<Record<PartnerRole, string>> = {
  partner: 'Bạn trò chuyện',
  tutor: 'Gia sư',
  interviewer: 'Người phỏng vấn',
};

export const SKIPPED_NOTE = 'đã bỏ qua';
export const SKIP_WARMUP_LABEL = 'Bỏ qua khởi động';
export const STAGE_BAR_LABEL = 'Các bước của buổi học';
export const COUNTDOWN_LABEL = 'Thời gian còn lại';

/** How a step of the bar looks. */
export type StepState = 'done' | 'current' | 'upcoming' | 'skipped';

export interface StageStep {
  stage: McStage;
  label: string;
  state: StepState;
}

/** The five steps in order: the ones before the current stage are done, a skipped warm-up is marked from the start. */
export function stageSteps(plan: Pick<SessionPlan, 'stageIndex' | 'warmupSkipped'>): StageStep[] {
  return MC_STAGES.map((stage, index) => {
    const skipped = stage === 'warmup' && plan.warmupSkipped;
    let state: StepState = 'upcoming';
    if (skipped) state = 'skipped';
    else if (index < plan.stageIndex) state = 'done';
    else if (index === plan.stageIndex) state = 'current';
    return { stage, label: STAGE_LABELS[stage], state };
  });
}

/** "Bỏ qua khởi động" is offered only before the warm-up is over and not yet skipped. */
export function canSkipWarmup(
  plan: Pick<SessionPlan, 'stage' | 'warmupSkipped'>,
  ended: boolean,
): boolean {
  return !ended && !plan.warmupSkipped && (plan.stage === 'greeting' || plan.stage === 'warmup');
}

/** Screen-reader sentence for the current step of the bar. */
export function currentStepText(plan: Pick<SessionPlan, 'stage' | 'stageIndex'>): string {
  return `Bước ${plan.stageIndex + 1} trên 5: ${STAGE_LABELS[plan.stage]}`;
}

/** Where the plan stands as far as the page can tell, for a plan that may have aged since it arrived. */
export function localHostTurnDue(
  plan: Pick<SessionPlan, 'stage' | 'hostTurnDue' | 'endsAt'>,
  wrapUpReserveSec: number,
  skewMs: number,
  nowMs: number,
): McHostTurn | null {
  if (plan.hostTurnDue) return plan.hostTurnDue;
  const inWrapUpWindow = Date.parse(plan.endsAt) - wrapUpReserveSec * 1000 <= nowMs + skewMs;
  return inWrapUpWindow && (plan.stage === 'warmup' || plan.stage === 'main') ? 'feedback' : null;
}
