import type { ConversationMode, PartnerRole, TopicSnapshot } from '@echo-lingo/contracts';

/** A scenario whose roles, setting or goals talk about an interview gets the interviewer. */
const INTERVIEW = /interview/i;

/**
 * Strategy for the partner's role (feature 009, research R5): a fixed rule from the mode and the
 * topic's scenario, never from learner text. The role is stored on the session and never changes.
 *
 * - free talk → Conversation Partner
 * - a role-play whose scenario is an interview → Interviewer
 * - every other topic, and image talk → English Tutor
 */
export function roleFor(
  mode: ConversationMode,
  scenario: TopicSnapshot['scenario'] | null | undefined,
): PartnerRole {
  if (mode === 'free') return 'partner';
  if (scenario && isInterview(scenario)) return 'interviewer';
  return 'tutor';
}

function isInterview({
  partnerRole,
  learnerRole,
  setting,
  goals,
}: TopicSnapshot['scenario']): boolean {
  return [partnerRole, learnerRole, setting, ...goals].some((text) => INTERVIEW.test(text));
}
