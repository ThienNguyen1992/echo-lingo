import { Module } from '@nestjs/common';
import { ClsModule } from 'nestjs-cls';

import { ensureRequestId } from './request-id';

interface RequestWithResponse {
  headers: Record<string, unknown>;
  res?: { setHeader(name: string, value: string): unknown; headersSent?: boolean };
}

/**
 * Keeps the request id in AsyncLocalStorage (`nestjs-cls`): `ClsService.getId()` returns it in
 * handlers, event code and outbound HTTP calls. The id is also echoed in the response header.
 */
@Module({
  imports: [
    ClsModule.forRoot({
      global: true,
      middleware: {
        mount: true,
        generateId: true,
        idGenerator: (req: RequestWithResponse) => ensureRequestId(req, req.res),
      },
    }),
  ],
})
export class CorrelationModule {}
