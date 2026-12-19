// Feature 011 smoke test (T022): signs up two learners, finishes a conversation through the
// gateway with the fake model, waits for `report:ready` and then for review cards in
// `/api/review/summary` (printing latency for SC-001), rates a card, verifies 409 on stale reps,
// checks cross-learner 404 privacy and 401 unauthenticated rejection, and soft-removes the card.
import { setTimeout as sleep } from 'node:timers/promises';

import {
  api,
  connect,
  once,
  registerLearner,
  sendTurn,
  startSession,
} from './corrections-stack.mjs';

const REPORT_DEADLINE_MS = Number(process.env.REPORT_SMOKE_DEADLINE_MS ?? 30_000);
const REVIEW_DEADLINE_MS = Number(process.env.REVIEW_SMOKE_DEADLINE_MS ?? 20_000);
const POLL_MS = 500;

function check(ok, message) {
  if (!ok) throw new Error(`Review smoke failed: ${message}`);
  console.log(`PASS: ${message}`);
}

async function finishSessionAndWaitReport(token) {
  const session = await startSession(token);
  const socket = await connect(token, session.id);
  try {
    for (const line of [
      'Yesterday I go to the supermarket.',
      'I bought fresh apples and bread there.',
      'Then I cooked dinner at home.',
    ]) {
      const turn = await sendTurn(socket, session.id, line);
      check(turn.ok, `turn completed (${line.slice(0, 24)}…)`);
    }
    const endedPromise = once(socket, 'session:ended', 10_000);
    const readyPromise = once(socket, 'report:ready', REPORT_DEADLINE_MS);
    socket.emit('session:end', { sessionId: session.id });
    const ended = await endedPromise;
    check(ended?.sessionId === session.id, 'session:ended received');
    const readyEvent = await readyPromise;
    check(readyEvent?.sessionId === session.id, 'report:ready received');
    const reportReadyAt = Date.now();

    const deadlineAt = Date.now() + REPORT_DEADLINE_MS;
    while (Date.now() < deadlineAt) {
      const res = await api('GET', `/api/sessions/${session.id}/report`, token);
      if (res.status === 200 && res.json?.status === 'ready') {
        check(
          Array.isArray(res.json.reviewItems) && res.json.reviewItems.length >= 1,
          'report has reviewItems',
        );
        return reportReadyAt;
      }
      await sleep(POLL_MS);
    }
    throw new Error(`Report ${session.id} did not become ready within ${REPORT_DEADLINE_MS} ms`);
  } finally {
    socket.disconnect();
  }
}

async function waitForReviewCards(token, reportReadyAt) {
  const deadlineAt = Date.now() + REVIEW_DEADLINE_MS;
  while (Date.now() < deadlineAt) {
    const res = await api('GET', '/api/review/summary', token);
    check(res.status === 200, `GET /api/review/summary returned ${res.status}`);
    if (res.json && res.json.total >= 1 && res.json.dueNow + res.json.newAvailable >= 1) {
      const latencyMs = Date.now() - reportReadyAt;
      console.log(`TIMING: report:ready -> review cards ready = ${latencyMs} ms`);
      return res.json;
    }
    await sleep(POLL_MS);
  }
  throw new Error(`Review cards did not appear within ${REVIEW_DEADLINE_MS} ms`);
}

async function fetchFirstCard(token) {
  const queueRes = await api('GET', '/api/review/queue?limit=20', token);
  const cards = queueRes.json ? queueRes.json.cards : null;
  check(
    queueRes.status === 200 && Array.isArray(cards) && cards.length >= 1,
    'GET /api/review/queue returned >= 1 card',
  );
  return cards[0];
}

async function assertReviewedSummary(token) {
  const afterSummary = await api('GET', '/api/review/summary', token);
  const reviewedToday = afterSummary.json ? afterSummary.json.reviewedToday : null;
  check(
    afterSummary.status === 200 && typeof reviewedToday === 'number' && reviewedToday >= 1,
    `summary reflects reviewedToday=${reviewedToday}`,
  );
  return afterSummary.json.total;
}

async function verifyRatingAndConflict(token) {
  const card = await fetchFirstCard(token);
  const payload = { rating: 3, expectedReps: card.reps, matched: true };

  const rated = await api('POST', `/api/review/cards/${card.id}/rating`, token, payload);
  const ratedReps = rated.json ? rated.json.reps : null;
  check(
    rated.status === 200 && ratedReps === card.reps + 1,
    'POST rating returns 200 with incremented reps',
  );

  const stale = await api('POST', `/api/review/cards/${card.id}/rating`, token, payload);
  const staleCode = stale.json ? stale.json.code : null;
  check(
    stale.status === 409 && staleCode === 'CARD_CHANGED',
    `stale expectedReps returns 409 CARD_CHANGED (got ${stale.status})`,
  );

  const totalBeforeDelete = await assertReviewedSummary(token);
  return { card, totalBeforeDelete };
}

async function verifyPrivacyAndDelete(ownerToken, otherToken, card, totalBeforeDelete) {
  const unauth = await api('GET', '/api/review/summary', undefined);
  check(
    unauth.status === 401,
    `unauthenticated GET /api/review/summary returns 401 (got ${unauth.status})`,
  );

  const foreignRate = await api('POST', `/api/review/cards/${card.id}/rating`, otherToken, {
    rating: 3,
    expectedReps: card.reps + 1,
    matched: true,
  });
  check(foreignRate.status === 404, `foreign POST rating returns 404 (got ${foreignRate.status})`);

  const foreignDelete = await api('DELETE', `/api/review/cards/${card.id}`, otherToken);
  check(foreignDelete.status === 404, `foreign DELETE returns 404 (got ${foreignDelete.status})`);

  const del1 = await api('DELETE', `/api/review/cards/${card.id}`, ownerToken);
  check(del1.status === 204, `owner DELETE returns 204 (got ${del1.status})`);
  const del2 = await api('DELETE', `/api/review/cards/${card.id}`, ownerToken);
  check(del2.status === 204, `repeat owner DELETE is idempotent 204 (got ${del2.status})`);

  const afterDelete = await api('GET', '/api/review/summary', ownerToken);
  check(
    afterDelete.status === 200 && afterDelete.json?.total === totalBeforeDelete - 1,
    `summary total decremented after soft delete (${totalBeforeDelete} -> ${afterDelete.json?.total})`,
  );
}

async function main() {
  const { token: ownerToken } = await registerLearner({ prefix: 'smoke-review' });
  const { token: otherToken } = await registerLearner({ prefix: 'smoke-review-other' });

  const reportReadyAt = await finishSessionAndWaitReport(ownerToken);
  await waitForReviewCards(ownerToken, reportReadyAt);
  const { card, totalBeforeDelete } = await verifyRatingAndConflict(ownerToken);
  await verifyPrivacyAndDelete(ownerToken, otherToken, card, totalBeforeDelete);
  console.log('Spaced review FSRS smoke test passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
