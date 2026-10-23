-- DropForeignKey
ALTER TABLE "creature_profile" DROP CONSTRAINT "creature_profile_loyalTribeId_fkey";

-- DropIndex
DROP INDEX "creature_profile_loyalTribeId_idx";

-- AlterTable
ALTER TABLE "creature_profile" DROP COLUMN "loyalTribeId";

-- AlterTable
ALTER TABLE "battlegear_profile" ADD COLUMN     "loyalTribeId" UUID;

-- CreateIndex
CREATE INDEX "battlegear_profile_loyalTribeId_idx" ON "battlegear_profile"("loyalTribeId");

-- AddForeignKey
ALTER TABLE "battlegear_profile" ADD CONSTRAINT "battlegear_profile_loyalTribeId_fkey" FOREIGN KEY ("loyalTribeId") REFERENCES "tribe"("id") ON DELETE SET NULL ON UPDATE CASCADE;
