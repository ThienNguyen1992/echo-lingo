import { Global, Module } from '@nestjs/common';

import { MinioRecordingStorage } from './minio-recording.storage';
import { RecordingStorage } from './recording-storage';
import { RecordingsController } from './recordings.controller';
import { RecordingsService } from './recordings.service';

/** Provides the `RecordingStorage` port; tests replace it with `MemoryRecordingStorage`. */
@Global()
@Module({
  controllers: [RecordingsController],
  providers: [{ provide: RecordingStorage, useClass: MinioRecordingStorage }, RecordingsService],
  exports: [RecordingStorage],
})
export class RecordingsModule {}
