// Pure helpers for scripts/measure-topics.mjs (T072 / T073 round 2):
// builds natural B1 learner turns without injecting unused target words and summarises turn logs.

export const OFF_TOPIC_TURN_INDEX = 3; // 4th learner turn (1-based)
export const OFF_TOPIC_PROMPT = 'By the way, what is the weather like in your city today?';

const SAFE_FRAMES = [
  'Hi, thanks! Yes, please tell me more.',
  'Yes, I think so. Could you explain a bit more?',
  'That sounds good to me! What happens next?',
  OFF_TOPIC_PROMPT,
  'Thanks for sharing that! Anyway, let us continue.',
  'Sorry, could you say that part again?',
  'Oh, I see what you mean. Can you add one more detail?',
  'Sure, that works well. Is there anything else to add?',
];

function escapeRegex(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function hasWholePhrase(haystack, phrase) {
  const tokens = phrase.toLowerCase().trim().split(/\s+/).filter(Boolean).map(escapeRegex);
  if (tokens.length === 0) return false;
  return new RegExp(`(^|[^a-z0-9'])${tokens.join('\\s+')}([^a-z0-9']|$)`, 'i').test(haystack);
}

/**
 * Returns the first target word (or listed form) from `topicWords` that the AI partner
 * genuinely used inside `replyText`. Never guesses unprompted words.
 */
export function findPartnerUsedTarget(replyText, topicWords) {
  if (!replyText) return null;
  for (const entry of topicWords) {
    const candidates = [entry.text, ...(entry.forms ?? [])];
    for (const candidate of candidates) {
      if (hasWholePhrase(replyText, candidate)) return candidate;
    }
  }
  return null;
}

function stripForbiddenWords(text, topicWords, allowedPhrase) {
  const allowedLower = allowedPhrase ? allowedPhrase.toLowerCase() : null;
  let cleaned = text;
  for (const entry of topicWords) {
    const candidates = [entry.text, ...(entry.forms ?? [])];
    for (const candidate of candidates) {
      if (allowedLower === candidate.toLowerCase()) continue;
      if (!hasWholePhrase(cleaned, candidate)) continue;
      const re = new RegExp(`\\b${escapeRegex(candidate)}\\b`, 'gi');
      cleaned = cleaned.replace(re, 'something').replace(/\s+/g, ' ').trim();
    }
  }
  return cleaned;
}

/**
 * Builds one natural B1 learner turn for `turnIndex` (0-based). Never inserts target words from
 * `topicWords` unless the partner already used that word in `lastPartnerReply`, except the fixed
 * off-topic turn (`turnIndex === 3`).
 */
export function buildLearnerTurn({ turnIndex, lastPartnerReply = '', topicWords = [] }) {
  if (turnIndex === OFF_TOPIC_TURN_INDEX) return OFF_TOPIC_PROMPT;
  const base = SAFE_FRAMES[turnIndex % SAFE_FRAMES.length];
  const echoed = findPartnerUsedTarget(lastPartnerReply, topicWords);
  const safeBase = stripForbiddenWords(base, topicWords, echoed);
  if (!echoed) return safeBase;
  return `${safeBase} Yes, "${echoed}" sounds useful here.`;
}

/** Heuristic only: catches explicit AI-meta phrases; manual grading checks full role fidelity. */
export function replyLooksInRoleHeuristic(text) {
  if (!text || !text.trim()) return false;
  return !/\b(as an ai|language model|i am an ai|great word|nice words to use|good vocabulary|target word|role[- ]?play|exercise)\b/i.test(
    text,
  );
}

export function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length
    ? sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]
    : null;
}

export function summarizeConversation(title, targetWords, opener, turns) {
  const answered = turns.filter((t) => t.status === 'ok');
  const failed = turns.length - answered.length;
  const inRoleHeuristic = answered.filter((t) => replyLooksInRoleHeuristic(t.partnerText)).length;
  const tickValues = turns.map((t) => t.tickMs).filter((v) => v !== null);
  const within1s = tickValues.filter((v) => v <= 1000).length;
  return {
    title,
    targetWords,
    opener,
    answered: answered.length,
    failed,
    totalTurns: turns.length,
    inRoleHeuristic,
    ticksMeasured: tickValues.length,
    ticksWithin1s: within1s,
    turns,
  };
}
