// Feature 010 smoke test (FB-25 / P19): registers a learner, starts a conversation, sends 3 turns,
// ends it, waits within a bounded deadline for async report generation + `report:ready`, and reads
// both `GET /api/sessions/:id/report` and `GET /api/users/me/progress?days=7` through the gateway.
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

async function main() {
  const { token } = await registerLearner({ prefix: 'smoke-report' });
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
    socket.emit('session:end', { sessionId: session.id });

    const ended = await endedPromise;
    check(ended?.sessionId === session.id, 'session:ended received on socket');

    const deadlineAt = Date.now() + REPORT_DEADLINE_MS;
    const readyEvent = await readyPromise;
    check(readyEvent?.sessionId === session.id, 'report:ready push received on socket');

    const report = await waitForReport(token, session.id, deadlineAt);
    check(
      report.status === 'ready',
      `GET /api/sessions/:id/report ready (status=${report.status})`,
    );
    check(Array.isArray(report.corrections), 'report carries corrections array');
    check(Array.isArray(report.vocabulary), 'report carries vocabulary array');
    check(report.avgTurnWords > 0, `report avgTurnWords=${report.avgTurnWords}`);
  } finally {
    socket.disconnect();
  }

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
