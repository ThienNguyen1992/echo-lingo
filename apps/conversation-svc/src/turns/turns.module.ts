import { Module } from '@nestjs/common';

import { CorrectionsModule } from '../corrections/corrections.module';
import { SessionsModule } from '../sessions/sessions.module';
import { RepeatCounter } from '../speech/repeat-counter';
import { ToolsModule } from '../tools/tools.module';
import { TargetWordMatcher } from '../vocabulary/target-word-matcher';

import { ActiveTurns } from './active-turns';
import { AudioTurnsController } from './audio-turns.controller';
import { DeliverCorrectionsStep } from './steps/deliver-corrections.step';
import { GenerateReplyStep } from './steps/generate-reply.step';
import { LoadHistoryStep } from './steps/load-history.step';
import { PersistLearnerMessageStep } from './steps/persist-learner-message.step';
import { PersistPartnerMessageStep } from './steps/persist-partner-message.step';
import { ResolveCorrectionModeStep } from './steps/resolve-correction-mode.step';
import { StartAnalysisStep } from './steps/start-analysis.step';
import { StoreRecordingStep } from './steps/store-recording.step';
import { SynthesizeSpeechStep } from './steps/synthesize-speech.step';
import { TrackTargetWordsStep } from './steps/track-target-words.step';
import { TranscribeAudioStep } from './steps/transcribe-audio.step';
import { ValidateInputStep } from './steps/validate-input.step';
import { AUDIO_TURN_STEPS, TURN_STEPS, TurnPipeline } from './turn-pipeline';
import type { TurnStep } from './turn-step';
import { TurnsController } from './turns.controller';
import { TurnsService } from './turns.service';

/** The order of the chain (research R3, R10). */
const STEPS = [
  ValidateInputStep,
  LoadHistoryStep,
  PersistLearnerMessageStep,
  ResolveCorrectionModeStep,
  StartAnalysisStep,
  TrackTargetWordsStep,
  SynthesizeSpeechStep,
  GenerateReplyStep,
  DeliverCorrectionsStep,
  PersistPartnerMessageStep,
];
/** A spoken turn: recognition, the same chain, and the learner's recording kept after it is stored. */
const AUDIO_STEPS = [
  TranscribeAudioStep,
  ValidateInputStep,
  LoadHistoryStep,
  PersistLearnerMessageStep,
  ResolveCorrectionModeStep,
  StartAnalysisStep,
  TrackTargetWordsStep,
  StoreRecordingStep,
  SynthesizeSpeechStep,
  GenerateReplyStep,
  DeliverCorrectionsStep,
  PersistPartnerMessageStep,
];

@Module({
  imports: [SessionsModule, CorrectionsModule, ToolsModule],
  controllers: [TurnsController, AudioTurnsController],
  providers: [
    ...new Set([...STEPS, ...AUDIO_STEPS]),
    TargetWordMatcher,
    {
      provide: TURN_STEPS,
      inject: STEPS,
      useFactory: (...steps: TurnStep[]) => new TurnPipeline(steps),
    },
    {
      provide: AUDIO_TURN_STEPS,
      inject: AUDIO_STEPS,
      useFactory: (...steps: TurnStep[]) => new TurnPipeline(steps),
    },
    ActiveTurns,
    RepeatCounter,
    TurnsService,
  ],
  exports: [ActiveTurns],
})
export class TurnsModule {}
