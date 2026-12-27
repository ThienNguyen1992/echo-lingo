-- Feature 009: 20 minutes joins the lengths a learner can choose.
ALTER TABLE "sessions" DROP CONSTRAINT "sessions_length_min_check";
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_length_min_check" CHECK ("length_min" IS NULL OR "length_min" IN (5, 10, 15, 20));
