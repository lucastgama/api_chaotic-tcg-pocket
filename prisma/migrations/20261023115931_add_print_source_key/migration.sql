-- AlterTable
ALTER TABLE "print" ADD COLUMN     "sourceKey" VARCHAR(320) NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "print_sourceKey_key" ON "print"("sourceKey");
