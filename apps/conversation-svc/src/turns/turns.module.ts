import { Module } from '@nestjs/common';

import { CorrectionsModule } from '../corrections/corrections.module';
import { ExplanationChecker } from '../explanations/explanation-checker';
import { ImageUploadValidator } from '../images/image-upload.validator';
import { ImagesModule } from '../images/images.module';
import { McModule } from '../mc/mc.module';
import { MemoryModule } from '../memory/memory.module';
import { PronunciationModule } from '../pronunciation/pronunciation.module';
import { SessionsModule } from '../sessions/sessions.module';
import { RepeatCounter } from '../speech/repeat-counter';
import { ToolsModule } from '../tools/tools.module';
import { TargetWordMatcher } from '../vocabulary/target-word-matcher';
import { WeaknessesModule } from '../weaknesses/weaknesses.module';

import { ActiveTurns } from './active-turns';
import { AudioTurnsController } from './audio-turns.controller';
import { FollowUpController } from './follow-up/follow-up.controller';
import { GenerateFollowUpStep } from './follow-up/generate-follow-up.step';
import { MarkFollowedUpStep } from './follow-up/mark-followed-up.step';
import { ValidateFollowUpStep } from './follow-up/validate-follow-up.step';
import { HostTurnsController } from './host/host-turns.controller';
import { ValidateHostTurnStep } from './host/validate-host-turn.step';
import { ImageTurnsController } from './image-turns.controller';
import { AcceptUploadStep } from './steps/accept-upload.step';
import { AutoEndStep } from './steps/auto-end.step';
import { AwaitCorrectionsStep } from './steps/await-corrections.step';
import { CheckExplanationStep } from './steps/check-explanation.step';
import { DeliverCorrectionsStep } from './steps/deliver-corrections.step';
import { GenerateReplyStep } from './steps/generate-reply.step';
import { LoadHistoryStep } from './steps/load-history.step';
import { McProgressStep } from './steps/mc-progress.step';
import { McStageStep } from './steps/mc-stage.step';
import { PersistLearnerMessageStep } from './steps/persist-learner-message.step';
import { PersistPartnerMessageStep } from './steps/persist-partner-message.step';
import { RecallMemoriesStep } from './steps/recall-memories.step';
import { RecallReviewWordsStep } from './steps/recall-review-words.step';
import { ResolveCorrectionModeStep } from './steps/resolve-correction-mode.step';
import { StartAnalysisStep } from './steps/start-analysis.step';
import { StoreRecordingStep } from './steps/store-recording.step';
import { SynthesizeSpeechStep } from './steps/synthesize-speech.step';
import { TrackTargetWordsStep } from './steps/track-target-words.step';
import { TranscribeAudioStep } from './steps/transcribe-audio.step';
import { ValidateInputStep } from './steps/validate-input.step';
import {
  AUDIO_TURN_STEPS,
  FOLLOW_UP_STEPS,
  HOST_TURN_STEPS,
  IMAGE_TURN_STEPS,
  TURN_STEPS,
  TurnPipeline,
} from './turn-pipeline';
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
  DeliverCorrectionsStep,
  RecallMemoriesStep,
  TrackTargetWordsStep,
  McStageStep,
  RecallReviewWordsStep,
  SynthesizeSpeechStep,
  GenerateReplyStep,
  CheckExplanationStep,
  AwaitCorrectionsStep,
  McProgressStep,
  PersistPartnerMessageStep,
  AutoEndStep,
];
/** A spoken turn: recognition, the same chain, and the learner's recording kept after it is stored. */
const AUDIO_STEPS = [
  TranscribeAudioStep,
  ValidateInputStep,
  LoadHistoryStep,
  PersistLearnerMessageStep,
  ResolveCorrectionModeStep,
  StartAnalysisStep,
  DeliverCorrectionsStep,
  RecallMemoriesStep,
  TrackTargetWordsStep,
  StoreRecordingStep,
  McStageStep,
  RecallReviewWordsStep,
  SynthesizeSpeechStep,
  GenerateReplyStep,
  CheckExplanationStep,
  AwaitCorrectionsStep,
  McProgressStep,
  PersistPartnerMessageStep,
  AutoEndStep,
];

/** A turn with a photo (feature 007): the same chain, with the photo checked and kept in memory first. */
const IMAGE_STEPS = [AcceptUploadStep, ...STEPS.filter((step) => step !== ValidateInputStep)];

/**
 * The follow-up after a watched video (feature 006, research R7): check the card, load history,
 * speak while writing, mark the card once a message was stored, write the question, store it.
 */
const FOLLOW_UP = [
  ValidateFollowUpStep,
  LoadHistoryStep,
  SynthesizeSpeechStep,
  MarkFollowedUpStep,
  GenerateFollowUpStep,
  PersistPartnerMessageStep,
];

/**
 * The host's own turn (feature 009, research R3): the learner stayed silent and the page asked for it;
 * the service's clock decides whether it is due. No learner message, no correction.
 */
const HOST_TURN = [
  ValidateHostTurnStep,
  LoadHistoryStep,
  McStageStep,
  SynthesizeSpeechStep,
  GenerateReplyStep,
  McProgressStep,
  PersistPartnerMessageStep,
  AutoEndStep,
];

@Module({
  imports: [
    SessionsModule,
    CorrectionsModule,
    ToolsModule,
    ImagesModule,
    McModule,
    MemoryModule,
    PronunciationModule,
    WeaknessesModule,
  ],
  controllers: [
    TurnsController,
    AudioTurnsController,
    ImageTurnsController,
    FollowUpController,
    HostTurnsController,
  ],
  providers: [
    ...new Set([...STEPS, ...AUDIO_STEPS, ...IMAGE_STEPS, ...FOLLOW_UP, ...HOST_TURN]),
    ExplanationChecker,
    ImageUploadValidator,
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
    {
      provide: IMAGE_TURN_STEPS,
      inject: IMAGE_STEPS,
      useFactory: (...steps: TurnStep[]) => new TurnPipeline(steps),
    },
    {
      provide: FOLLOW_UP_STEPS,
      inject: FOLLOW_UP,
      useFactory: (...steps: TurnStep[]) => new TurnPipeline(steps),
    },
    {
      provide: HOST_TURN_STEPS,
      inject: HOST_TURN,
      useFactory: (...steps: TurnStep[]) => new TurnPipeline(steps),
    },
    ActiveTurns,
    RepeatCounter,
    TurnsService,
  ],
  exports: [ActiveTurns],
})
export class TurnsModule {}
