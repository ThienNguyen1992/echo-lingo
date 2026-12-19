-- CreateEnum
CREATE TYPE "SessionReportStatus" AS ENUM ('pending', 'ready', 'short');

-- CreateTable
CREATE TABLE "session_reports" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "status" "SessionReportStatus" NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "corrections" JSONB NOT NULL DEFAULT '[]',
    "vocabulary" JSONB NOT NULL DEFAULT '[]',
    "words_per_minute" DOUBLE PRECISION,
    "filler_count" INTEGER NOT NULL DEFAULT 0,
    "avg_turn_words" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "avg_pronunciation_score" DOUBLE PRECISION,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "session_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "session_reports_session_id_key" ON "session_reports"("session_id");

-- AddForeignKey
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express (feature 010 FB-01).
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_words_per_minute_check" CHECK ("words_per_minute" IS NULL OR "words_per_minute" >= 0);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_filler_count_check" CHECK ("filler_count" >= 0);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_avg_turn_words_check" CHECK ("avg_turn_words" >= 0);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_avg_pronunciation_score_check" CHECK ("avg_pronunciation_score" IS NULL OR ("avg_pronunciation_score" >= 0 AND "avg_pronunciation_score" <= 100));
