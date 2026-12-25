-- Feature 014 (data-model.md sessions.weakness_focus): 1 or 2 closed WeaknessKey values on
-- weakness-practice sessions; NULL for every other session.
-- AlterTable
ALTER TABLE "sessions" ADD COLUMN "weakness_focus" JSONB;

-- Enforce null or a JSON array of 1 or 2 elements (application validates WeaknessKey values).
ALTER TABLE "sessions"
  ADD CONSTRAINT "sessions_weakness_focus_check" CHECK (
    "weakness_focus" IS NULL
    OR (jsonb_typeof("weakness_focus") = 'array' AND jsonb_array_length("weakness_focus") BETWEEN 1 AND 2)
  );
