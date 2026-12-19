-- AlterTable
ALTER TABLE "session_reports" ADD COLUMN     "good_phrases" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "review_items" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "practice_minutes" INTEGER NOT NULL DEFAULT 0;

-- Rules Prisma cannot express (feature 010 report v2).
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_good_phrases_check" CHECK (jsonb_typeof("good_phrases") = 'array' AND jsonb_array_length("good_phrases") <= 6);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_review_items_check" CHECK (jsonb_typeof("review_items") = 'array' AND jsonb_array_length("review_items") <= 40);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_practice_minutes_check" CHECK ("practice_minutes" >= 0);
