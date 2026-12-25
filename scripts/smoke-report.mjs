// Feature 010 smoke test (FB-25 / P19, T066): registers a learner, starts a conversation, sends 3
// turns, ends it, waits within a bounded deadline for async report generation + `report:ready`
// (recording end -> ready latency for SC-001), verifies v2 report fields, practice exercises, retry
// status codes (409/404/401), cross-learner privacy (404), and `GET /api/users/me/progress?days=7`
// through the gateway. Runs with `LLM_PROVIDER=fake`.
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
const PROGRESS_DEADLINE_MS = 10_000;
const POLL_MS = 500;
const REVIEW_GROUPS = ['pronunciation', 'grammar', 'vocabulary', 'expression'];
const ITEM_KEY_RE = /^[0-9a-f]{16}$/;

function check(ok, message) {
  if (!ok) throw new Error(`Smoke check failed: ${message}`);
  console.log(`PASS: ${message}`);
}

async function waitForReport(token, sessionId, deadlineAt) {
  while (Date.now() < deadlineAt) {
    const res = await api('GET', `/api/sessions/${sessionId}/report`, token);
    if (res.status === 200 && res.json && res.json.status !== 'pending') {
      return res.json;
    }
    check(res.status === 202, `GET /api/sessions/${sessionId}/report returned ${res.status}`);
    await sleep(POLL_MS);
  }
  throw new Error(
    `Report for session ${sessionId} did not become ready within ${REPORT_DEADLINE_MS} ms`,
  );
}

async function waitForProgress(token) {
  const deadlineAt = Date.now() + PROGRESS_DEADLINE_MS;
  while (Date.now() < deadlineAt) {
    const res = await api('GET', '/api/users/me/progress?days=7', token);
    check(res.status === 200, `GET /api/users/me/progress?days=7 returned ${res.status}`);
    if (res.json && res.json.totalSessions >= 1 && res.json.streak >= 1) {
      return res.json;
    }
    await sleep(POLL_MS);
  }
  throw new Error(
    `Learner progress did not reflect finished session within ${PROGRESS_DEADLINE_MS} ms`,
  );
}

function checkReportBase(report) {
  check(report.status === 'ready', `GET /api/sessions/:id/report ready (status=${report.status})`);
  check(Array.isArray(report.corrections), 'report carries corrections array');
  check(Array.isArray(report.vocabulary), 'report carries vocabulary array');
  check(report.avgTurnWords > 0, `report avgTurnWords=${report.avgTurnWords}`);
}

function checkReviewParts(report) {
  const table = report.reviewTable;
  const validGroups =
    Boolean(table) &&
    REVIEW_GROUPS.every((group) => Number.isInteger(table[group]) && table[group] >= 0);
  check(validGroups, 'reviewTable carries 4 non-negative integer groups');
  const sum = REVIEW_GROUPS.reduce((total, group) => total + table[group], 0);
  check(
    report.pointsToPractise === sum,
    `pointsToPractise (${report.pointsToPractise}) equals sum of 4 groups (${sum})`,
  );
  check(
    typeof report.practiceMinutes === 'number' &&
      Number.isFinite(report.practiceMinutes) &&
      report.practiceMinutes >= 0,
    `practiceMinutes is a number (${report.practiceMinutes})`,
  );
  check(Array.isArray(report.goodPhrases), 'goodPhrases is an array');
  const itemsOk =
    Array.isArray(report.reviewItems) &&
    report.reviewItems.every((item) => ITEM_KEY_RE.test(item?.itemKey ?? ''));
  check(itemsOk, `reviewItems (${report.reviewItems?.length ?? 0}) each carry 16-hex itemKey`);
}

function checkListeningItems(listening) {
  const validList = Array.isArray(listening) && listening.length <= 5;
  const validItems =
    validList &&
    listening.every(
      (item) =>
        Array.isArray(item?.options) &&
        item.options.length === 3 &&
        Number.isInteger(item.correctIndex) &&
        item.correctIndex >= 0 &&
        item.correctIndex <= 2,
    );
  check(
    validItems,
    `practice.listening (${listening?.length ?? 0} <= 5) has 3 options and correctIndex 0..2`,
  );
}

function checkSpeakAgain(speakAgain) {
  if (speakAgain === null) {
    check(true, 'practice.speakAgain is null');
    return;
  }
  const targets = speakAgain?.targetPhrases;
  const validTargets = Array.isArray(targets) && targets.length >= 2 && targets.length <= 5;
  check(validTargets, `practice.speakAgain has 2-5 targetPhrases (${targets?.length ?? 0})`);
}

function checkPracticeParts(report) {
  const validPractice = report.practice === null || typeof report.practice === 'object';
  check(validPractice, 'practice is null or an object');
  if (report.practice) {
    checkListeningItems(report.practice.listening);
    checkSpeakAgain(report.practice.speakAgain);
  }
  const validGoals = report.goalResults === null || Array.isArray(report.goalResults);
  check(validGoals && report.goalResults === null, 'free-talk report has goalResults=null');
}

async function checkRetryAndPrivacy(ownerToken, otherToken, sessionId) {
  const retryPath = `/api/sessions/${sessionId}/report/retry`;
  const readyRetry = await api('POST', retryPath, ownerToken);
  check(
    readyRetry.status === 409 && readyRetry.json?.code === 'REPORT_NOT_RETRYABLE',
    `POST retry on ready report returns 409 REPORT_NOT_RETRYABLE (got ${readyRetry.status} ${readyRetry.json?.code ?? ''})`,
  );

  const foreignRetry = await api('POST', retryPath, otherToken);
  check(
    foreignRetry.status === 404,
    `POST retry as another learner returns 404 (got ${foreignRetry.status})`,
  );

  const unauthRetry = await api('POST', retryPath, undefined);
  check(
    unauthRetry.status === 401,
    `POST retry without token returns 401 (got ${unauthRetry.status})`,
  );

  const foreignRead = await api('GET', `/api/sessions/${sessionId}/report`, otherToken);
  check(
    foreignRead.status === 404,
    `GET report as another learner returns 404 (got ${foreignRead.status})`,
  );
}

async function runConversationAndReport(token) {
  const session = await startSession(token);
  const socket = await connect(token, session.id);

  try {
    for (const line of [
      'Yesterday I go to Da Nang by train.',
      'The beach was very sunny and relaxing.',
      'I hope to visit there again next summer.',
    ]) {
      const turn = await sendTurn(socket, session.id, line);
      check(turn.ok, `turn completed (${line.slice(0, 24)}…)`);
    }

    const endedPromise = once(socket, 'session:ended', 10_000);
    const readyPromise = once(socket, 'report:ready', REPORT_DEADLINE_MS);
    const endEmittedAt = Date.now();
    socket.emit('session:end', { sessionId: session.id });

    const ended = await endedPromise;
    check(ended?.sessionId === session.id, 'session:ended received on socket');

    const deadlineAt = Date.now() + REPORT_DEADLINE_MS;
    const readyEvent = await readyPromise;
    const reportReadyMs = Date.now() - endEmittedAt;
    check(readyEvent?.sessionId === session.id, 'report:ready push received on socket');
    console.log(`TIMING: session end -> report:ready = ${reportReadyMs} ms`);

    const report = await waitForReport(token, session.id, deadlineAt);
    checkReportBase(report);
    checkReviewParts(report);
    checkPracticeParts(report);
    return session.id;
  } finally {
    socket.disconnect();
  }
}

async function main() {
  const { token } = await registerLearner({ prefix: 'smoke-report' });
  const { token: otherToken } = await registerLearner({ prefix: 'smoke-report-other' });
  const sessionId = await runConversationAndReport(token);

  await checkRetryAndPrivacy(token, otherToken, sessionId);

  const progress = await waitForProgress(token);
  check(
    progress.days === 7 && progress.series.length === 7,
    'GET /api/users/me/progress returns 7-day series',
  );
  check(
    progress.streak >= 1 && progress.totalSessions >= 1,
    `progress updated (streak=${progress.streak}, sessions=${progress.totalSessions})`,
  );
  console.log('Session feedback & progress smoke test passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
