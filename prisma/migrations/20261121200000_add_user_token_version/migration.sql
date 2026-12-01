-- Credentials become revocable: every token carries the user's token version,
-- and raising it invalidates every token issued before.

-- AlterTable
ALTER TABLE "user" ADD COLUMN "tokenVersion" INTEGER NOT NULL DEFAULT 0;
