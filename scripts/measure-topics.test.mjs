import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import {
  buildLearnerTurn,
  findPartnerUsedTarget,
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

  it('may repeat a target word only when the AI partner genuinely used it in the previous reply', () => {
    const words = [{ text: 'reservation', forms: ['reservations'] }];
    const msg = buildLearnerTurn({
      turnIndex: 1,
      lastPartnerReply: 'Welcome! Do you have a reservation under your name?',
      topicWords: words,
    });
    assert.match(msg, /reservation/i);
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
