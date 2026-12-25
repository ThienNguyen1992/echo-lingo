// Pure helpers for scripts/measure-topics.mjs (T072 / T073 / T078):
// builds natural B1 learner turns without injecting unused target words (a simulated learner that
// answers what the partner just asked, or generic frames as the offline fallback) and summarises
// turn logs.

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
 * Offline fallback (`PERSONA=frames`, or no model key): a generic B1 turn for `turnIndex`
 * (0-based). Never contains a target word of `topicWords` and never echoes the partner's words
 * (that echo once provoked a vocabulary remark, T078). The fixed off-topic turn is
 * `turnIndex === 3`.
 */
export function buildLearnerTurn({ turnIndex, topicWords = [] }) {
  if (turnIndex === OFF_TOPIC_TURN_INDEX) return OFF_TOPIC_PROMPT;
  const base = SAFE_FRAMES[turnIndex % SAFE_FRAMES.length];
  return stripForbiddenWords(base, topicWords, null);
}

export const PERSONA_SYSTEM =
  'You role-play a Vietnamese learner of English at CEFR level B1 who is in the scene below. ' +
  'Reply to what the partner just said or asked, in your own words, as a real person would: ' +
  'answer the question directly and add one small, concrete detail (a name, a number, a place, ' +
  'a preference) that fits the scene. Use simple everyday English, one or two short sentences, ' +
  'at most 25 words. Never mention vocabulary, words, English practice, a lesson or an exercise. ' +
  'Never praise or comment on how the partner speaks. Do not ask more than one short question. ' +
  'Output only your reply, with no quotes and no labels.';

/**
 * The request for the simulated learner. It sees the scene (not the goals and never the target
 * words) and the last turns, so its answers follow the partner instead of steering the scene.
 */
export function buildPersonaRequest({ learnerRole, setting, history, lastPartnerReply }) {
  const recent = history
    .slice(-6)
    .map((line) => `${line.who}: ${line.text}`)
    .join('\n');
  const parts = [
    `Scene: ${setting}`,
    `You are: ${learnerRole}.`,
    recent ? `Conversation so far:\n${recent}` : '',
    `The partner just said: ${lastPartnerReply}`,
    'Your reply:',
  ];
  return { systemInstruction: PERSONA_SYSTEM, userText: parts.filter(Boolean).join('\n\n') };
}

/** The first text part of a Gemini generateContent response ('' when there is none). */
export function geminiText(json) {
  const text = json?.candidates?.[0]?.content?.parts?.[0]?.text;
  return typeof text === 'string' ? text : '';
}

/** Trims the model's answer to one short learner message (no labels, quotes or line breaks). */
export function cleanPersonaText(raw, maxChars = 200) {
  if (typeof raw !== 'string') return '';
  const text = raw
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(you|learner|me)\s*:\s*/i, '')
    .replace(/^["'\u201c\u2018]+|["'\u201d\u2019]+$/g, '')
    .trim();
  return text.length > maxChars ? text.slice(0, maxChars).replace(/\s+\S*$/, '') : text;
}

/** Target words in the learner's own text that the partner had not used in its last reply. */
export function learnerOnlyTargets(learnerText, lastPartnerReply, topicWords) {
  return topicWords
    .flatMap((entry) => [entry.text, ...(entry.forms ?? [])])
    .filter(
      (candidate) =>
        hasWholePhrase(learnerText, candidate) && !hasWholePhrase(lastPartnerReply, candidate),
    );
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
