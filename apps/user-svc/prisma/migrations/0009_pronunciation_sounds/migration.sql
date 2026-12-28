-- Feature 008: the latest outcomes of each sound per learner (the sound map).
CREATE TABLE "pronunciation_sound_stats" (
    "user_id" UUID NOT NULL,
    "phone" TEXT NOT NULL,
    "recent" TEXT[],
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pronunciation_sound_stats_pkey" PRIMARY KEY ("user_id","phone")
);

ALTER TABLE "pronunciation_sound_stats" ADD CONSTRAINT "pronunciation_sound_stats_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
