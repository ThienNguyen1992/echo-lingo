-- CreateTable
CREATE TABLE "review_cards" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "item_key" VARCHAR(16) NOT NULL,
    "kind" TEXT NOT NULL,
    "item_group" TEXT NOT NULL,
    "prompt" VARCHAR(1000) NOT NULL,
    "answer" VARCHAR(1000) NOT NULL,
    "example" VARCHAR(300),
    "source_session_id" UUID NOT NULL,
    "state" SMALLINT NOT NULL DEFAULT 0,
    "due" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "stability" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "difficulty" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "scheduled_days" INTEGER NOT NULL DEFAULT 0,
    "learning_steps" INTEGER NOT NULL DEFAULT 0,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "last_review" TIMESTAMPTZ(3),
    "removed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "review_logs" (
    "id" UUID NOT NULL,
    "card_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "rating" SMALLINT NOT NULL,
    "state_before" SMALLINT NOT NULL,
    "due_before" TIMESTAMPTZ(3) NOT NULL,
    "matched" BOOLEAN,
    "stability_after" DOUBLE PRECISION NOT NULL,
    "difficulty_after" DOUBLE PRECISION NOT NULL,
    "scheduled_days_after" INTEGER NOT NULL,
    "reviewed_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "review_cards_user_id_item_key_key" ON "review_cards"("user_id", "item_key");

-- CreateIndex
CREATE INDEX "review_cards_user_id_due_idx" ON "review_cards"("user_id", "due") WHERE "removed_at" IS NULL;

-- CreateIndex
CREATE INDEX "review_logs_user_id_reviewed_at_idx" ON "review_logs"("user_id", "reviewed_at");

-- AddForeignKey
ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_card_id_fkey" FOREIGN KEY ("card_id") REFERENCES "review_cards"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CheckConstraints
ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_kind_check" CHECK ("kind" IN ('mistake', 'word', 'phrase'));
ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_item_group_check" CHECK ("item_group" IN ('pronunciation', 'grammar', 'vocabulary', 'expression'));
ALTER TABLE "review_cards" ADD CONSTRAINT "review_cards_state_check" CHECK ("state" BETWEEN 0 AND 3);
ALTER TABLE "review_logs" ADD CONSTRAINT "review_logs_rating_check" CHECK ("rating" BETWEEN 1 AND 4);
