-- Feature 009 (data-model.md sessions): the plan of a guided session.
-- A session from before this feature keeps NULL in the four nullable columns.
-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "length_min" SMALLINT,
ADD COLUMN     "partner_role" VARCHAR(16),
ADD COLUMN     "mc_stage" VARCHAR(12),
ADD COLUMN     "mc_stage_turns" SMALLINT NOT NULL DEFAULT 0,
ADD COLUMN     "mc_stage_started_at" TIMESTAMPTZ(3),
ADD COLUMN     "warmup_skipped" BOOLEAN NOT NULL DEFAULT false;

-- Rules Prisma cannot express
ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_length_min_check" CHECK ("length_min" IS NULL OR "length_min" IN (5, 10, 15)),
  ADD CONSTRAINT "sessions_partner_role_check" CHECK ("partner_role" IS NULL OR "partner_role" IN ('tutor', 'partner', 'interviewer')),
  ADD CONSTRAINT "sessions_mc_stage_check" CHECK ("mc_stage" IS NULL OR "mc_stage" IN ('greeting', 'warmup', 'main', 'feedback', 'closing')),
  ADD CONSTRAINT "sessions_mc_stage_turns_check" CHECK ("mc_stage_turns" >= 0),
  ADD CONSTRAINT "sessions_plan_all_or_none_check" CHECK (
    ("length_min" IS NULL AND "partner_role" IS NULL AND "mc_stage" IS NULL AND "mc_stage_started_at" IS NULL)
    OR ("length_min" IS NOT NULL AND "partner_role" IS NOT NULL AND "mc_stage" IS NOT NULL AND "mc_stage_started_at" IS NOT NULL)
  );
