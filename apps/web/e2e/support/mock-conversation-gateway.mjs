// T042: a stand-in for the gateway's Socket.IO namespace `/conversation` in the Playwright
// smoke tests (the REST routes are mocked with page.route). Any token is accepted, every
// session can be joined, and each learner message gets a short scripted reply in pieces.
//   node e2e/support/mock-conversation-gateway.mjs   (port 3101)
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';

import { Server } from 'socket.io';

const PORT = Number(process.env.MOCK_GATEWAY_PORT ?? 3101);
export const MOCK_REPLY = 'Nice to meet you! What do you like to do on weekends?';

const httpServer = createServer((req, res) => {
  if (req.url === '/health') return res.writeHead(200).end('ok');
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
  };
};

io.of('/conversation').on('connection', (socket) => {
  socket.on('session:join', ({ sessionId }, ack) => {
    socket.join(`session:${sessionId}`);
    ack?.({ ok: true });
  });
  socket.on('turn:text', async ({ sessionId, text }) => {
    const room = io.of('/conversation').to(`session:${sessionId}`);
    room.emit('turn:accepted', { message: message(sessionId, 'learner', text) });
    const words = MOCK_REPLY.split(/(?<= )/);
    for (const word of words) {
      await new Promise((resolve) => setTimeout(resolve, 30));
      room.emit('reply:delta', { sessionId, text: word });
    }
    room.emit('reply:done', {
      sessionId,
      message: message(sessionId, 'partner', MOCK_REPLY),
      state: 'complete',
      turnCount: 1,
    });
  });
});

httpServer.listen(PORT, '127.0.0.1', () => {
  console.log(`mock conversation gateway on http://127.0.0.1:${PORT}`);
});
