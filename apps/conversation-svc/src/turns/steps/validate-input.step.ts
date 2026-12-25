import { TurnRequest } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** A recognised text: no 1,000-character limit, only not empty. */
const SpokenText = z.string().trim().min(1);

/**
 * Trims the learner text and checks 1–1,000 characters (data-model.md Message.content, FR-003).
 * Throws before the stream opens, so the gateway gets 400 VALIDATION_FAILED as JSON.
 *
 * A spoken turn is different: its text comes from recognition, not from the request, and is
 * bounded by the 60 s recording limit rather than `TURN_TEXT_MAX` (feature 004 narrows 003's
 * limit); only an empty text is still refused.
 */
@Injectable()
export class ValidateInputStep extends TurnStep {
  readonly name = 'validate-input';

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    if (context.audio) {
      context.input = SpokenText.parse(context.input);
    } else {
      const request = TurnRequest.parse(context.body ?? {});
      context.input = request.text;
      context.voice = request.voice ?? true;
      context.advanceStep = request.advanceStep === true;
    }
    await next();
  }
}
