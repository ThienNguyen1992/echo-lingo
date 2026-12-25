import { CONVERSATION_ERROR_CODES, HostTurnRequest } from '@echo-lingo/contracts';
import { ApiException } from '@echo-lingo/nest-common';
import { Injectable } from '@nestjs/common';

import { Clock } from '../../mc/clock';
import { planSnapshot } from '../../mc/mc-planner';
import { hostTurnDue } from '../../mc/session-state-machine';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/**
 * First step of a host turn (feature 009, research R3): the session must have a plan, and by the
 * service's own clock a host turn must be due. A page that asks too early (or lies about the time)
 * gets `409 MC_NOT_DUE` as JSON before the stream opens, and no reply is written.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility).
 */
@Injectable()
export class ValidateHostTurnStep extends TurnStep {
  readonly name = 'validate-host-turn';

  constructor(private readonly clock: Clock) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const request = HostTurnRequest.safeParse(context.body ?? {});
    if (!request.success) {
      throw new ApiException(400, 'VALIDATION_FAILED', 'The request is not valid');
    }
    const snapshot = planSnapshot(context.session);
    if (!snapshot) {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.MC_NOT_ACTIVE,
        'This conversation has no stages',
      );
    }
    if (hostTurnDue(snapshot, this.clock.now()) === null) {
      throw new ApiException(
        409,
        CONVERSATION_ERROR_CODES.MC_NOT_DUE,
        'It is not time for the host to speak yet',
      );
    }
    context.hostTurn = true;
    context.voice = request.data.voice ?? true;
    await next();
  }
}
