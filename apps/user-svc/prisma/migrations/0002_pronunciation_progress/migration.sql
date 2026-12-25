-- CreateTable
CREATE TABLE "processed_events" (
    "event_id" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "processed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "processed_events_pkey" PRIMARY KEY ("event_id")
);

-- CreateTable
CREATE TABLE "progress_daily" (
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "pron_attempts" INTEGER NOT NULL DEFAULT 0,
    "pron_avg" DOUBLE PRECISION,

    CONSTRAINT "progress_daily_pkey" PRIMARY KEY ("user_id","day")
);

-- CreateTable
CREATE TABLE "pronunciation_group_scores" (
    "user_id" UUID NOT NULL,
    "category" TEXT NOT NULL,
    "overall" DOUBLE PRECISION NOT NULL,
    "accuracy" DOUBLE PRECISION NOT NULL,
    "fluency" DOUBLE PRECISION NOT NULL,
    "prosody" DOUBLE PRECISION NOT NULL,
    "scored_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "pronunciation_group_scores_pkey" PRIMARY KEY ("user_id","category")
);

-- AddForeignKey
ALTER TABLE "progress_daily" ADD CONSTRAINT "progress_daily_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pronunciation_group_scores" ADD CONSTRAINT "pronunciation_group_scores_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

