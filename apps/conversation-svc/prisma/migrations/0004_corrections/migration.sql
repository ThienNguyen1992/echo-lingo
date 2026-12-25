-- CreateEnum
CREATE TYPE "CorrectionMode" AS ENUM ('fluency_first', 'balanced', 'accuracy_first');

-- CreateEnum
CREATE TYPE "MistakeKind" AS ENUM ('grammar', 'wording', 'pronunciation');

-- CreateEnum
CREATE TYPE "MistakeCategory" AS ENUM ('tense', 'subject_verb_agreement', 'article', 'preposition', 'word_order', 'plural_noun', 'pronoun', 'word_choice', 'collocation', 'conjunction', 'modal_verb', 'comparison', 'question_form', 'other');

-- CreateTable
CREATE TABLE "mistakes" (
    "id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "message_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "MistakeKind" NOT NULL,
    "category" "MistakeCategory" NOT NULL,
    "changes_meaning" BOOLEAN NOT NULL,
    "wrong" TEXT NOT NULL,
    "corrected" TEXT NOT NULL,
    "natural" TEXT NOT NULL,
    "explanation_vi" TEXT NOT NULL,
    "mode" "CorrectionMode" NOT NULL,
    "card_shown" BOOLEAN NOT NULL DEFAULT false,
    "dismissed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mistakes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mistakes_session_id_created_at_idx" ON "mistakes"("session_id", "created_at");

-- CreateIndex
CREATE INDEX "mistakes_session_id_category_idx" ON "mistakes"("session_id", "category");

-- CreateIndex
CREATE UNIQUE INDEX "mistakes_message_id_position_key" ON "mistakes"("message_id", "position");

-- AddForeignKey
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "messages"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Rules Prisma cannot express (specs/012-correction-modes/data-model.md "mistakes").
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_position_check" CHECK ("position" >= 0);
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_wrong_length_check" CHECK (char_length("wrong") BETWEEN 1 AND 300);
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_corrected_length_check" CHECK (char_length("corrected") BETWEEN 1 AND 1000);
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_natural_length_check" CHECK (char_length("natural") BETWEEN 1 AND 1000);
ALTER TABLE "mistakes" ADD CONSTRAINT "mistakes_explanation_vi_length_check" CHECK (char_length("explanation_vi") BETWEEN 1 AND 400);
