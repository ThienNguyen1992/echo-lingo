-- AlterEnum
ALTER TYPE "SessionReportStatus" ADD VALUE 'unavailable';

-- AlterTable
ALTER TABLE "session_reports" ADD COLUMN     "retry_count" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "failure_kind" VARCHAR(24);

-- Rules Prisma cannot express (feature 010 unavailable and retry). The enum value is compared as text:
-- PostgreSQL does not let a value added in this same transaction be used yet.
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_retry_count_check" CHECK ("retry_count" BETWEEN 0 AND 3);
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_unavailable_failure_kind_check" CHECK ("status"::text <> 'unavailable' OR "failure_kind" IS NOT NULL);
