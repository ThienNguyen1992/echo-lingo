import { Global, Module } from '@nestjs/common';

import { PromptBundle } from './prompt-bundle';

/** Loads the prompt files once at startup (a missing directory stops the service). */
@Global()
@Module({
  providers: [{ provide: PromptBundle, useFactory: () => PromptBundle.load() }],
  exports: [PromptBundle],
})
export class PromptsModule {}
