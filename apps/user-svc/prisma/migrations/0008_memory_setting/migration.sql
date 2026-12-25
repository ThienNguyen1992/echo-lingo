-- Feature 016: may the partner remember facts? null = the learner was not asked yet.
ALTER TABLE "profiles" ADD COLUMN "memory_enabled" BOOLEAN;
