-- Feature 016 (data-model.md): memories with their vectors, the name of a broken rule, and the mark
-- that a session was searched for facts. Only a superuser can create the extension; where it exists
-- already (infra/postgres/init.sql, ADR-0022) this line changes nothing.
CREATE EXTENSION IF NOT EXISTS vector;

-- CreateEnum
CREATE TYPE "MemoryKind" AS ENUM ('interest', 'work_study', 'goal', 'person', 'plan', 'other');

-- AlterTable
ALTER TABLE "sessions" ADD COLUMN     "memories_made_at" TIMESTAMPTZ(3);

-- AlterTable
ALTER TABLE "mistakes" ADD COLUMN     "rule" VARCHAR(80),
ADD COLUMN     "similar_mistake_id" UUID;

-- CreateTable
CREATE TABLE "memories" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "kind" "MemoryKind" NOT NULL,
    "text" VARCHAR(160) NOT NULL,
    "session_id" UUID NOT NULL,
    "source_message_id" UUID NOT NULL,
    "embedding" vector(384),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,
    "last_used_at" TIMESTAMPTZ(3),

    CONSTRAINT "memories_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "memories_user_id_last_seen_at_idx" ON "memories"("user_id", "last_seen_at" DESC);

-- AddForeignKey
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_similar_mistake_id_fkey" FOREIGN KEY ("similar_mistake_id") REFERENCES "mistakes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "memories" ADD CONSTRAINT "memories_source_message_id_fkey" FOREIGN KEY ("source_message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;

