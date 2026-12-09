import type { IncomingMessage } from 'node:http';

import { AUDIO_MAX_BYTES } from '@echo-lingo/contracts';
import type { INestApplicationContext } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { ServerOptions } from 'socket.io';

/**
 * A spoken turn travels as one binary message of up to 10 MB (`AUDIO_MAX_BYTES`) plus a little
 * for the event envelope, so the limit is 11 MB instead of socket.io's 1 MB (research R4).
 */
export const MAX_SOCKET_PAYLOAD_BYTES = AUDIO_MAX_BYTES + 1024 * 1024;

/**
 * Socket.IO server settings of the gateway: CORS for the web client only (`WEB_ORIGIN`), and a
 * browser connecting from any other origin is refused at the handshake.
 */
export class GatewayIoAdapter extends IoAdapter {
  constructor(
    app: INestApplicationContext,
    private readonly webOrigin: string,
  ) {
    super(app);
  }

  override createIOServer(port: number, options?: ServerOptions): unknown {
    return super.createIOServer(port, {
      ...options,
      cors: { origin: this.webOrigin, credentials: true },
      // FR-026: a silent drop (Wi-Fi gone, laptop asleep) is noticed within pingInterval +
      // pingTimeout = 5 s on both sides, so the banner shows in time.
      pingInterval: 3_000,
      pingTimeout: 2_000,
      maxHttpBufferSize: MAX_SOCKET_PAYLOAD_BYTES,
      allowRequest: (
        req: IncomingMessage,
        callback: (error: string | null | undefined, allowed: boolean) => void,
      ) => {
        const origin = req.headers.origin;
        callback(null, origin === undefined || origin === this.webOrigin);
      },
    });
  }
}
