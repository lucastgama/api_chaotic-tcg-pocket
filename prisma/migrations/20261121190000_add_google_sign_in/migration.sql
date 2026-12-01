-- Google sign-in: an account may have no password (created through Google),
-- and is linked to at most one Google account by its `sub`.

-- AlterTable
ALTER TABLE "user" ALTER COLUMN "passwordHash" DROP NOT NULL;
ALTER TABLE "user" ADD COLUMN "googleId" VARCHAR(255);

-- CreateIndex
CREATE UNIQUE INDEX "user_googleId_key" ON "user"("googleId");
