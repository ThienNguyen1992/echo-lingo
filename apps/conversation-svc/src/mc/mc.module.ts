import { Module } from '@nestjs/common';

import { Clock, SystemClock } from './clock';

/** Feature 009: what the stage engine needs from the outside world (the clock). */
@Module({
  providers: [{ provide: Clock, useClass: SystemClock }],
  exports: [Clock],
})
export class McModule {}
