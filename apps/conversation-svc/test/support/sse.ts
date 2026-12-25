import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { USER_ID_HEADER } from '@echo-lingo/contracts';
import type { INestApplication } from '@nestjs/common';

export interface SseEvent {
  event: string;
  data: unknown;
}

/** Parses a whole `text/event-stream` body into its events. */
export function parseSse(body: string): SseEvent[] {
  return body
    .split('\n\n')
    .filter((block) => block.trim())
    .map((block) => {
      const lines = block.split('\n');
      const event = lines.find((l) => l.startsWith('event: '))?.slice(7) ?? 'message';
      const data = lines
        .filter((l) => l.startsWith('data: '))
        .map((l) => l.slice(6))
        .join('\n');
      return { event, data: JSON.parse(data) as unknown };
    });
}

/** The app on a random local port, for calls that must stream (fetch, not supertest). */
export async function baseUrlOf(app: INestApplication): Promise<string> {
  const server = app.getHttpServer() as Server;
  if (!server.listening) await app.listen(0, '127.0.0.1');
  const address = server.address() as AddressInfo;
  return `http://127.0.0.1:${address.port}`;
}

/** `POST /sessions/:id/turns` as the gateway calls it. */
export function postTurn(
  baseUrl: string,
  userId: string,
  sessionId: string,
  body: unknown,
  signal?: AbortSignal,
): Promise<Response> {
  return fetch(`${baseUrl}/sessions/${sessionId}/turns`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', [USER_ID_HEADER]: userId },
    body: JSON.stringify(body),
    signal,
  });
}
