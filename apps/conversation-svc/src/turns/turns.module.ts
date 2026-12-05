import { Module } from '@nestjs/common';

import { SessionsModule } from '../sessions/sessions.module';

import { ActiveTurns } from './active-turns';
import { GenerateReplyStep } from './steps/generate-reply.step';
import { LoadHistoryStep } from './steps/load-history.step';
import { PersistLearnerMessageStep } from './steps/persist-learner-message.step';
import { PersistPartnerMessageStep } from './steps/persist-partner-message.step';
import { ValidateInputStep } from './steps/validate-input.step';
import { TURN_STEPS, TurnPipeline } from './turn-pipeline';
import type { TurnStep } from './turn-step';
import { TurnsController } from './turns.controller';
import { TurnsService } from './turns.service';

/** The order of the chain (research R3). */
const STEPS = [
  ValidateInputStep,
  LoadHistoryStep,
  PersistLearnerMessageStep,
  GenerateReplyStep,
  PersistPartnerMessageStep,
];

@Module({
  imports: [SessionsModule],
  controllers: [TurnsController],
  providers: [
    ...STEPS,
    {
      provide: TURN_STEPS,
      inject: STEPS,
      useFactory: (...steps: TurnStep[]) => new TurnPipeline(steps),
    },
    ActiveTurns,
    TurnsService,
  ],
  exports: [ActiveTurns],
})
export class TurnsModule {}
