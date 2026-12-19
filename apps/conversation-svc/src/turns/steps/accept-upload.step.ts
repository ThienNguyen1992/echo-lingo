import { randomUUID } from 'node:crypto';

import { TURN_TEXT_MAX, UPLOAD_PLACEHOLDER } from '@echo-lingo/contracts';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';

import { ImageUploadValidator } from '../../images/image-upload.validator';
import { PictureMemory } from '../../images/picture-memory';
import { TurnStep } from '../turn-step';
import type { TurnContext } from '../turn-step';

/** The fields that travel with the photo: an optional line and the voice switch (contracts §3). */
const UploadFields = z.object({
  text: z.string().trim().max(TURN_TEXT_MAX).optional(),
  voice: z.enum(['true', 'false']).optional(),
});

/**
 * First step of a photo turn (research R7): checks the caption, checks and re-encodes the photo
 * (type from the bytes, at most 1,568 px, no metadata), keeps only that copy in the memory of the
 * conversation and drops the original at once. A refusal is thrown before the stream opens, so
 * nothing was stored and nothing went to the model (SC-008). The learner message later holds the
 * caption, or the English placeholder line when there is none.
 *
 * Chain of Responsibility pattern (https://refactoring.guru/design-patterns/chain-of-responsibility):
 * the upload-handling `TurnStep` ahead of history loading and reply streaming.
 */
@Injectable()
export class AcceptUploadStep extends TurnStep {
  readonly name = 'accept-upload';

  constructor(
    private readonly validator: ImageUploadValidator,
    private readonly memory: PictureMemory,
  ) {
    super();
  }

  async handle(context: TurnContext, next: () => Promise<void>): Promise<void> {
    const fields = UploadFields.parse(context.body ?? {});
    const original = context.upload ?? new Uint8Array(0);
    const picture = await this.validator.prepare(original);
    context.upload = undefined; // the original is not needed again, and nothing else may keep it
    const id = randomUUID();
    this.memory.put(context.session.id, id, picture);
    context.photoId = id;
    context.input = fields.text && fields.text.length > 0 ? fields.text : UPLOAD_PLACEHOLDER;
    context.voice = fields.voice !== 'false';
    await next();
  }
}
