// T042/T053: a stand-in for the gateway's Socket.IO namespace `/conversation` in the Playwright
// smoke tests (the REST routes are mocked with page.route). Any token is accepted, every
// session can be joined, and each learner message gets a short scripted reply in pieces.
// "long story" → a slow reply that `turn:cancel` stops; "trigger:blocked" → LLM_BLOCKED;
// `turn:audio` → `turn:transcript` (MOCK_TRANSCRIPT) then the same scripted reply (feature 004);
// `session:end` → `session:ended` (42 s, 1 turn); `GET /__drop?session=ID&ms=N` → cuts that
// session's sockets and refuses its joins for N ms (a lost network, T077).
//   node e2e/support/mock-conversation-gateway.mjs   (port 3101)
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { Server } from 'socket.io';

const PORT = Number(process.env.MOCK_GATEWAY_PORT ?? 3101);
export const MOCK_REPLY = 'Nice to meet you! What do you like to do on weekends?';
export const MOCK_TRANSCRIPT = 'Hello Sam, I would like to practise speaking.';
export const MOCK_LONG_REPLY =
  'Once upon a time, a young traveller arrived in a small town by the sea. ' +
  'Every morning she walked to the market and talked to the fishermen. What would you do next?';

/** Sessions whose network is "down" until the given time (parallel tests share this process). */
const downUntil = new Map();
const isDown = (sessionId) => Date.now() < (downUntil.get(sessionId) ?? 0);

const httpServer = createServer((req, res) => {
  if (req.url === '/health') return res.writeHead(200).end('ok');
  if (req.url?.startsWith('/__drop')) {
    const params = new URL(req.url, 'http://x').searchParams;
    const sessionId = params.get('session') ?? '';
    downUntil.set(sessionId, Date.now() + Number(params.get('ms') ?? '5000'));
    // A lost transport (not a server-side disconnect), so the client reconnects by itself.
    for (const socket of io.of('/conversation').sockets.values()) {
      if (socket.rooms.has(`session:${sessionId}`)) socket.conn.close();
    }
    return res.writeHead(200).end('dropped');
  }
  res.writeHead(404).end();
});
const io = new Server(httpServer, {
  cors: { origin: 'http://127.0.0.1:3100', credentials: true },
});
const seqs = new Map();

const message = (sessionId, author, content) => {
  const seq = (seqs.get(sessionId) ?? 1) + 1;
  seqs.set(sessionId, seq);
  return {
    id: randomUUID(),
    seq,
    author,
    content,
    state: 'complete',
    createdAt: new Date().toISOString(),
    hasRecording: false,
    audioDurationMs: author === 'learner' ? 1200 : null,
  };
};

const running = new Map();

async function streamReply(room, sessionId, text, delayMs, stopped) {
  for (const word of text.split(/(?<= )/)) {
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (stopped()) return;
    room.emit('reply:delta', { sessionId, text: word });
  }
  room.emit('reply:done', {
    sessionId,
    message: message(sessionId, 'partner', text),
    state: 'complete',
    turnCount: 1,
  });
}

io.of('/conversation').on('connection', (socket) => {
  socket.on('session:join', ({ sessionId }, ack) => {
    if (isDown(sessionId)) return socket.conn.close();
    socket.join(`session:${sessionId}`);
    ack?.({ ok: true });
  });
  socket.on('turn:text', async ({ sessionId, text }) => {
    // Only the sending socket: parallel tests share one session id.
    const room = socket;
    room.emit('turn:accepted', { message: message(sessionId, 'learner', text) });
    if (text.includes('trigger:blocked')) {
      room.emit('error', { code: 'LLM_BLOCKED', message: 'blocked', sessionId });
      return;
    }
    const turn = { stopped: false };
    running.set(socket.id, turn);
    const slow = text.toLowerCase().includes('long story');
    await streamReply(
      room,
      sessionId,
      slow ? MOCK_LONG_REPLY : MOCK_REPLY,
      slow ? 250 : 30,
      () => turn.stopped,
    );
    running.delete(socket.id);
  });
  // A recording: recognised after a short pause, then answered like a typed message.
  socket.on('turn:audio', async ({ sessionId, audio }) => {
    if (!audio || audio.length === 0) {
      return socket.emit('error', { code: 'AUDIO_INVALID', message: 'empty', sessionId });
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
    socket.emit('turn:transcript', { text: MOCK_TRANSCRIPT });
    await new Promise((resolve) => setTimeout(resolve, 150));
    socket.emit('turn:accepted', { message: message(sessionId, 'learner', MOCK_TRANSCRIPT) });
    const turn = { stopped: false };
    running.set(socket.id, turn);
    await streamReply(socket, sessionId, MOCK_REPLY, 30, () => turn.stopped);
    running.delete(socket.id);
  });
  socket.on('session:end', ({ sessionId }) => {
    const turn = running.get(socket.id);
    if (turn) turn.stopped = true;
    running.delete(socket.id);
    socket.emit('session:ended', { sessionId, durationSec: 42, turnCount: 1 });
  });
  socket.on('turn:cancel', ({ sessionId }) => {
    const turn = running.get(socket.id);
    if (!turn) return;
    turn.stopped = true;
    running.delete(socket.id);
    socket.emit('reply:done', { sessionId, message: null, state: 'stopped', turnCount: 0 });
  });
});

httpServer.listen(PORT, '127.0.0.1', () => {
  console.log(`mock conversation gateway on http://127.0.0.1:${PORT}`);
});
