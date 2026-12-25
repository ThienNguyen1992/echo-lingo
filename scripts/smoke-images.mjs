import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { api, connect, registerLearner, startSession } from './corrections-stack.mjs';

const MEDIA_SVC = process.env.MEDIA_SVC_URL ?? 'http://localhost:4003';
const TIMEOUT_MS = 20_000;
const WITH_GPS_PATH = resolve('apps/conversation-svc/test/fixtures/images/with-gps.jpg');

function check(ok, message) {
  if (!ok) throw new Error(`Smoke check failed: ${message}`);
  console.log(`PASS: ${message}`);
}

function runImageSocketTurn(socket, sessionId, emitEvent, payload) {
  return new Promise((resolveTurn, rejectTurn) => {
    let accepted = null;
    let cards = [];
    const timer = setTimeout(() => {
      cleanup();
      rejectTurn(new Error(`${emitEvent} timed out after ${TIMEOUT_MS} ms`));
    }, TIMEOUT_MS);
    const onAccepted = (data) => {
      accepted = data; // it carries the message only; the socket is in one session
    };
    const onImages = (data) => {
      if (data?.sessionId === sessionId) cards = data.cards ?? [];
    };
    const onDone = (data) => {
      if (data?.sessionId !== sessionId) return;
      cleanup();
      resolveTurn({ accepted, cards, message: data.message });
    };
    const onErr = (data) => {
      if (data?.sessionId && data.sessionId !== sessionId) return;
      cleanup();
      rejectTurn(new Error(`${emitEvent} error: ${JSON.stringify(data)}`));
    };
    function cleanup() {
      clearTimeout(timer);
      socket.off('turn:accepted', onAccepted);
      socket.off('reply:images', onImages);
      socket.off('reply:done', onDone);
      socket.off('reply:error', onErr);
      socket.off('error', onErr);
    }
    socket.on('turn:accepted', onAccepted);
    socket.on('reply:images', onImages);
    socket.on('reply:done', onDone);
    socket.on('reply:error', onErr);
    socket.on('error', onErr);
    socket.emit(emitEvent, payload);
  });
}

async function readUsage() {
  const res = await fetch(`${MEDIA_SVC.replace(/\/$/, '')}/images/usage`);
  check(res.ok, `GET /images/usage -> ${res.status}`);
  return res.json();
}

async function verifyStockAndAnother(token) {
  const before = await readUsage();
  const session = await startSession(token);
  const socket = await connect(token, session.id);
  try {
    const first = await runImageSocketTurn(socket, session.id, 'turn:text', {
      sessionId: session.id,
      text: 'Can you show me a photo of a market?',
      voice: false,
    });
    check(first.cards.length > 0, `place message returned ${first.cards.length} image card(s)`);

    const second = await runImageSocketTurn(socket, session.id, 'turn:text', {
      sessionId: session.id,
      text: 'Show me another picture.',
      voice: false,
    });
    const firstIds = new Set(first.cards.map((c) => `${c.provider}:${c.id}`));
    const fresh = second.cards.some((c) => !firstIds.has(`${c.provider}:${c.id}`));
    check(second.cards.length > 0 && fresh, '"another" returned a different stock photo');
  } finally {
    socket.disconnect();
  }
  const after = await readUsage();
  const searchDelta = Number(after.searches ?? 0) - Number(before.searches ?? 0);
  check(searchDelta === 1, `media usage recorded 1 search for both turns (delta=${searchDelta})`);
}

async function verifyImageTalkSteps(token) {
  const started = await api('POST', '/api/sessions', token, { mode: 'image', theme: 'markets' });
  check(started.status === 201, `Image talk session created (${started.status})`);
  const session = started.json;
  check(session.messages?.[0]?.imageStep === 1, 'Image talk opener starts at step 1 (describe)');

  const socket = await connect(token, session.id);
  try {
    const step2 = await runImageSocketTurn(socket, session.id, 'turn:text', {
      sessionId: session.id,
      text: 'I see colorful fruit stalls and busy shoppers.',
      voice: false,
      advanceStep: true,
    });
    check(step2.message?.imageStep === 2, '"Next step" moves Image talk to step 2 (guess)');
  } finally {
    socket.disconnect();
  }
}

async function verifyUpload(token) {
  const bytes = readFileSync(WITH_GPS_PATH);
  check(bytes.includes(Buffer.from('Exif')), 'with-gps.jpg fixture carries EXIF bytes');

  const session = await startSession(token);
  const socket = await connect(token, session.id);
  try {
    const uploaded = await runImageSocketTurn(socket, session.id, 'image:upload', {
      sessionId: session.id,
      image: bytes,
      mime: 'image/jpeg',
      voice: false,
    });
    const images = uploaded.accepted ? uploaded.accepted.message.images : [];
    const card = images[0];
    check(
      Boolean(card && card.kind === 'upload' && card.kept === false),
      'upload accepted with kept: false',
    );
    const text = uploaded.message ? uploaded.message.content : '';
    check(text.includes('I can see'), 'fake partner saw the re-encoded upload');
  } finally {
    socket.disconnect();
  }

  const reloaded = await api('GET', `/api/sessions/${session.id}`, token);
  const messages = reloaded.json ? reloaded.json.messages : [];
  const uploadMsg = messages.find((m) => (m.images || []).some((i) => i.kind === 'upload'));
  check(
    Boolean(uploadMsg && uploadMsg.images[0].kept === false),
    'reload keeps only { kind: upload, kept: false }',
  );
}

async function verifyGatewayBlock(token) {
  const blocked = await api('GET', '/api/media/images/search?q=markets', token);
  check(blocked.status === 404, `gateway blocks /api/media/images/search with ${blocked.status}`);
}

async function main() {
  const { token } = await registerLearner({ prefix: 'smoke-img' });
  await verifyStockAndAnother(token);
  await verifyImageTalkSteps(token);
  await verifyUpload(token);
  await verifyGatewayBlock(token);
  console.log('Image discussion smoke test passed.');
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
