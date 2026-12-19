-- AlterTable
ALTER TABLE "session_reports" ADD COLUMN     "practice" JSONB,
ADD COLUMN     "goal_results" JSONB;

-- Rules Prisma cannot express (feature 010 practice and goal results)
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_practice_check" CHECK ("practice" IS NULL OR (jsonb_typeof("practice") = 'object' AND jsonb_typeof("practice"->'listening') = 'array' AND jsonb_array_length("practice"->'listening') <= 5));
ALTER TABLE "session_reports" ADD CONSTRAINT "session_reports_goal_results_check" CHECK ("goal_results" IS NULL OR (jsonb_typeof("goal_results") = 'array' AND jsonb_array_length("goal_results") <= 4));
