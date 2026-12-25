-- Feature 005 (specs/005-topic-modes/data-model.md): library and own topics, a copy of the topic on
-- each session that starts from one, the first use of each target word, and own-topic generation
-- attempts (daily limit). Free-talk sessions keep topic_id and topic_snapshot NULL.
-- CreateEnum
CREATE TYPE "TopicKind" AS ENUM ('library', 'own');

-- CreateEnum
CREATE TYPE "TopicCategory" AS ENUM ('everyday', 'situations', 'work_study');

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "topic_id" UUID,
ADD COLUMN     "topic_snapshot" JSONB;

-- CreateTable
CREATE TABLE "topics" (
    "id" UUID NOT NULL,
    "kind" "TopicKind" NOT NULL,
    "slug" TEXT,
    "owner_id" UUID,
    "title" TEXT NOT NULL,
    "summary_vi" TEXT NOT NULL,
    "category" "TopicCategory" NOT NULL,
    "level" "CefrLevel" NOT NULL,
    "scenario" JSONB NOT NULL,
    "target_words" JSONB NOT NULL,
    "request" TEXT,
    "content_hash" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "topics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "topic_generations" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "topic_generations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "target_word_uses" (
    "session_id" UUID NOT NULL,
    "word" TEXT NOT NULL,
    "message_id" UUID NOT NULL,
    "used_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "target_word_uses_pkey" PRIMARY KEY ("session_id","word")
);

-- CreateIndex
CREATE UNIQUE INDEX "topics_slug_key" ON "topics"("slug");

-- CreateIndex
CREATE INDEX "topics_kind_level_category_idx" ON "topics"("kind", "level", "category");

-- CreateIndex
CREATE INDEX "topics_owner_id_created_at_idx" ON "topics"("owner_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "topic_generations_user_id_created_at_idx" ON "topic_generations"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_topic_id_fkey" FOREIGN KEY ("topic_id") REFERENCES "topics"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "target_word_uses" ADD CONSTRAINT "target_word_uses_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "target_word_uses" ADD CONSTRAINT "target_word_uses_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Rules Prisma cannot express (data-model.md "topics", "sessions").
ALTER TABLE "topics" ADD CONSTRAINT "topics_kind_owner_check" CHECK (
    ("kind" = 'library' AND "slug" IS NOT NULL AND "owner_id" IS NULL)
    OR ("kind" = 'own' AND "owner_id" IS NOT NULL AND "slug" IS NULL)
);
ALTER TABLE "topics" ADD CONSTRAINT "topics_level_check" CHECK ("level" <> 'C2');
ALTER TABLE "topics" ADD CONSTRAINT "topics_title_length_check" CHECK (char_length("title") BETWEEN 3 AND 80);
ALTER TABLE "topics" ADD CONSTRAINT "topics_summary_vi_length_check" CHECK (char_length("summary_vi") BETWEEN 3 AND 160);
ALTER TABLE "topics" ADD CONSTRAINT "topics_request_length_check" CHECK ("request" IS NULL OR char_length("request") BETWEEN 3 AND 200);
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_topic_snapshot_check" CHECK (
    ("mode" IN ('topic', 'custom')) = ("topic_snapshot" IS NOT NULL)
);
