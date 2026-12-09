-- Feature 004: a spoken learner message keeps the length of the speech, the recognised words and,
-- when the learner allows it, the key of the recording in MinIO. All three stay NULL for typed
-- messages and for partner messages.
ALTER TABLE "messages" ADD COLUMN "audio_key" TEXT,
ADD COLUMN "audio_duration_ms" INTEGER,
ADD COLUMN "words" JSONB;
