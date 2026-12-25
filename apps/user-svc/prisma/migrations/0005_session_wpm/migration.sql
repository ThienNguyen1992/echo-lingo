-- AlterTable
ALTER TABLE "progress_daily" ADD COLUMN     "wpm_avg" DOUBLE PRECISION,
ADD COLUMN     "wpm_weight" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "session_progress_weights" (
    "session_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "duration_sec" INTEGER NOT NULL,
    "turn_count" INTEGER NOT NULL,

    CONSTRAINT "session_progress_weights_pkey" PRIMARY KEY ("session_id")
);

-- CreateIndex
CREATE INDEX "session_progress_weights_user_id_day_idx" ON "session_progress_weights"("user_id", "day");

-- AddForeignKey
ALTER TABLE "session_progress_weights" ADD CONSTRAINT "session_progress_weights_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
