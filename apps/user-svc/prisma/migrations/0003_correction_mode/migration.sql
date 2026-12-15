-- CreateEnum
CREATE TYPE "CorrectionMode" AS ENUM ('fluency_first', 'balanced', 'accuracy_first');

-- AlterTable
ALTER TABLE "profiles" ADD COLUMN     "correction_mode" "CorrectionMode" NOT NULL DEFAULT 'balanced';
