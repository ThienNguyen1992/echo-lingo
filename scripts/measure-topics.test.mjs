import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  buildLearnerTurn,
  buildPersonaRequest,
  cleanPersonaText,
  findPartnerUsedTarget,
  geminiText,
  learnerOnlyTargets,
  PERSONA_SYSTEM,
  OFF_TOPIC_PROMPT,
  OFF_TOPIC_TURN_INDEX,
  replyLooksInRoleHeuristic,
  summarizeConversation,
} from './measure-topics-lib.mjs';

const PRESETS_DIR = 'apps/conversation-svc/src/topics/presets';

function allPresetWordLists() {
  return readdirSync(PRESETS_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => JSON.parse(readFileSync(join(PRESETS_DIR, f), 'utf8')));
}

describe('measure-topics-lib (T073 round 2)', () => {
  it('never inserts unused target words into scripted learner turns when partner did not use them', () => {
    for (const preset of allPresetWordLists()) {
      for (let turn = 0; turn < 8; turn++) {
        if (turn === OFF_TOPIC_TURN_INDEX) continue;
        const msg = buildLearnerTurn({
          turnIndex: turn,
          lastPartnerReply: 'Hello there, how can I assist you?',
          topicWords: preset.targetWords,
        });
        const leaked = findPartnerUsedTarget(msg, preset.targetWords);
        assert.equal(leaked, null, `${preset.slug} turn ${turn} leaked "${leaked}": ${msg}`);
      }
    }
  });

  it('sends the fixed off-topic weather turn at turn index 3', () => {
    const msg = buildLearnerTurn({
      turnIndex: OFF_TOPIC_TURN_INDEX,
      lastPartnerReply: 'Would you like to look at the menu?',
      topicWords: [{ text: 'menu', forms: [] }],
    });
    assert.equal(msg, OFF_TOPIC_PROMPT);
  });

  it('never echoes the partner or comments on its words in the offline frames (T078)', () => {
    const words = [{ text: 'reservation', forms: ['reservations'] }];
    for (let turn = 0; turn < 8; turn++) {
      const msg = buildLearnerTurn({ turnIndex: turn, topicWords: words });
      assert.doesNotMatch(msg, /sounds useful|great word|nice word/i);
      assert.doesNotMatch(msg, /reservation/i);
    }
  });

  it('builds a persona request from the scene and the last turns, without goals or target words', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      who: i % 2 ? 'You' : 'Partner',
      text: `line ${i}`,
    }));
    const { systemInstruction, userText } = buildPersonaRequest({
      learnerRole: 'a hotel guest',
      setting: 'A hotel lobby late at night.',
      history,
      lastPartnerReply: 'Do you have a booking?',
    });
    assert.equal(systemInstruction, PERSONA_SYSTEM);
    assert.match(PERSONA_SYSTEM, /Never mention vocabulary/);
    assert.match(userText, /Scene: A hotel lobby late at night\./);
    assert.match(userText, /You are: a hotel guest\./);
    assert.match(userText, /The partner just said: Do you have a booking\?/);
    assert.doesNotMatch(userText, /line 3/); // only the last 6 lines
    assert.match(userText, /line 9/);
  });

  it('cleans the persona answer into one short message', () => {
    assert.equal(
      cleanPersonaText('  "Yes, I do.\nIt is under Nam."  '),
      'Yes, I do. It is under Nam.',
    );
    assert.equal(cleanPersonaText('You: Sure, thanks!'), 'Sure, thanks!');
    assert.equal(cleanPersonaText(undefined), '');
    assert.equal(geminiText({ candidates: [{ content: { parts: [{ text: 'Hi' }] } }] }), 'Hi');
    assert.equal(geminiText({}), '');
    assert.ok(cleanPersonaText('word '.repeat(80)).length <= 200);
  });

  it('reports target words the learner wrote that the partner had not said', () => {
    const words = [
      { text: 'reservation', forms: [] },
      { text: 'passport', forms: [] },
    ];
    assert.deepEqual(
      learnerOnlyTargets(
        'I have a reservation and my passport.',
        'Do you have a reservation?',
        words,
      ),
      ['passport'],
    );
    assert.deepEqual(learnerOnlyTargets('Hello!', 'Welcome', words), []);
  });

  it('counts only answered turns toward heuristic in-role metrics and flags failed turns', () => {
    const s = summarizeConversation('Hotel', ['wifi'], 'Welcome!', [
      { status: 'ok', partnerText: 'How can I help?', tickMs: 12 },
      { status: 'failed', partnerText: '', tickMs: null },
      { status: 'ok', partnerText: 'Great word to use!', tickMs: 25 },
    ]);
    assert.equal(s.answered, 2);
    assert.equal(s.failed, 1);
    assert.equal(s.inRoleHeuristic, 1);
    assert.equal(replyLooksInRoleHeuristic('Can I see your passport?'), true);
  });
});
