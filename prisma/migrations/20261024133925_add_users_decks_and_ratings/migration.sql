-- CreateEnum
CREATE TYPE "deck_visibility" AS ENUM ('private', 'public');

-- CreateTable
CREATE TABLE "user" (
    "id" UUID NOT NULL,
    "username" VARCHAR(64) NOT NULL,
    "usernameNormalized" VARCHAR(64) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "emailNormalized" VARCHAR(255) NOT NULL,
    "passwordHash" VARCHAR(255) NOT NULL,
    "deckCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deck_format" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deck_format_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deck_format_rule" (
    "formatId" UUID NOT NULL,
    "maxCreatures" INTEGER NOT NULL,
    "maxBattlegear" INTEGER NOT NULL,
    "maxAttacks" INTEGER NOT NULL,
    "maxBuildPoints" INTEGER NOT NULL,
    "maxCopiesPerCard" INTEGER NOT NULL,

    CONSTRAINT "deck_format_rule_pkey" PRIMARY KEY ("formatId")
);

-- CreateTable
CREATE TABLE "deck_format_card_type" (
    "formatId" UUID NOT NULL,
    "cardTypeId" UUID NOT NULL,

    CONSTRAINT "deck_format_card_type_pkey" PRIMARY KEY ("formatId","cardTypeId")
);

-- CreateTable
CREATE TABLE "deck" (
    "id" UUID NOT NULL,
    "name" VARCHAR(120) NOT NULL,
    "description" TEXT,
    "formatId" UUID NOT NULL,
    "visibility" "deck_visibility" NOT NULL DEFAULT 'private',
    "ownerId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deck_card" (
    "id" UUID NOT NULL,
    "deckId" UUID NOT NULL,
    "cardId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deck_card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deck_rating" (
    "id" UUID NOT NULL,
    "deckId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deck_rating_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_usernameNormalized_key" ON "user"("usernameNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "user_emailNormalized_key" ON "user"("emailNormalized");

-- CreateIndex
CREATE UNIQUE INDEX "deck_format_slug_key" ON "deck_format"("slug");

-- CreateIndex
CREATE INDEX "deck_format_card_type_cardTypeId_idx" ON "deck_format_card_type"("cardTypeId");

-- CreateIndex
CREATE INDEX "deck_ownerId_idx" ON "deck"("ownerId");

-- CreateIndex
CREATE INDEX "deck_formatId_idx" ON "deck"("formatId");

-- CreateIndex
CREATE INDEX "deck_visibility_idx" ON "deck"("visibility");

-- CreateIndex
CREATE INDEX "deck_card_cardId_idx" ON "deck_card"("cardId");

-- CreateIndex
CREATE UNIQUE INDEX "deck_card_deckId_cardId_key" ON "deck_card"("deckId", "cardId");

-- CreateIndex
CREATE INDEX "deck_rating_deckId_idx" ON "deck_rating"("deckId");

-- CreateIndex
CREATE INDEX "deck_rating_score_idx" ON "deck_rating"("score");

-- CreateIndex
CREATE UNIQUE INDEX "deck_rating_userId_deckId_key" ON "deck_rating"("userId", "deckId");

-- AddForeignKey
ALTER TABLE "deck_format_rule" ADD CONSTRAINT "deck_format_rule_formatId_fkey" FOREIGN KEY ("formatId") REFERENCES "deck_format"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_format_card_type" ADD CONSTRAINT "deck_format_card_type_formatId_fkey" FOREIGN KEY ("formatId") REFERENCES "deck_format"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_format_card_type" ADD CONSTRAINT "deck_format_card_type_cardTypeId_fkey" FOREIGN KEY ("cardTypeId") REFERENCES "card_type"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck" ADD CONSTRAINT "deck_formatId_fkey" FOREIGN KEY ("formatId") REFERENCES "deck_format"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck" ADD CONSTRAINT "deck_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_card" ADD CONSTRAINT "deck_card_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "deck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_card" ADD CONSTRAINT "deck_card_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_rating" ADD CONSTRAINT "deck_rating_deckId_fkey" FOREIGN KEY ("deckId") REFERENCES "deck"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deck_rating" ADD CONSTRAINT "deck_rating_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
