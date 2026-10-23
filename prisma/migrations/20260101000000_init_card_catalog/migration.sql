-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateTable
CREATE TABLE "card_type" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_type_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tribe" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tribe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rarity" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "displayName" VARCHAR(64) NOT NULL,
    "colorHex" VARCHAR(9),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rarity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "element" (
    "id" UUID NOT NULL,
    "slug" VARCHAR(64) NOT NULL,
    "name" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "element_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_set" (
    "id" UUID NOT NULL,
    "code" VARCHAR(32) NOT NULL,
    "name" VARCHAR(128),
    "releaseDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_set_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card" (
    "id" UUID NOT NULL,
    "code" VARCHAR(160) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "normalizedName" VARCHAR(160) NOT NULL,
    "cardTypeId" UUID NOT NULL,
    "sourceId" VARCHAR(128),
    "fingerprint" VARCHAR(64),
    "ability" TEXT,
    "flavorText" TEXT,
    "artist" VARCHAR(255),
    "isUnique" BOOLEAN NOT NULL DEFAULT false,
    "isAnimated" BOOLEAN NOT NULL DEFAULT false,
    "exclusive" VARCHAR(64),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "card_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "print" (
    "id" UUID NOT NULL,
    "cardId" UUID NOT NULL,
    "setId" UUID,
    "rarityId" UUID,
    "collectorNumber" VARCHAR(32),
    "sourceCollectorNumber" VARCHAR(64),
    "setSizeHint" INTEGER,
    "imageAssetId" VARCHAR(128),
    "thumbAssetId" VARCHAR(128),
    "splashAssetId" VARCHAR(128),
    "imageAltAssetId" VARCHAR(128),
    "imageAlt2AssetId" VARCHAR(128),
    "avatarAssetId" VARCHAR(128),
    "animatedAssetId" VARCHAR(128),
    "imageUrl" VARCHAR(512),
    "imageFullUrl" VARCHAR(512),
    "imageAvatarUrl" VARCHAR(512),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "print_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "card_element" (
    "cardId" UUID NOT NULL,
    "elementId" UUID NOT NULL,

    CONSTRAINT "card_element_pkey" PRIMARY KEY ("cardId","elementId")
);

-- CreateTable
CREATE TABLE "card_energy" (
    "id" UUID NOT NULL,
    "cardId" UUID NOT NULL,
    "elementId" UUID NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "card_energy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "creature_profile" (
    "cardId" UUID NOT NULL,
    "tribeId" UUID,
    "courage" INTEGER,
    "power" INTEGER,
    "wisdom" INTEGER,
    "speed" INTEGER,
    "energy" INTEGER,
    "mugicCounters" INTEGER,
    "gender" VARCHAR(64),
    "isBrainwashed" BOOLEAN NOT NULL DEFAULT false,
    "brainwashedEffect" TEXT,
    "isLoyal" BOOLEAN NOT NULL DEFAULT false,
    "loyalTribeId" UUID,
    "isLegendary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "creature_profile_pkey" PRIMARY KEY ("cardId")
);

-- CreateTable
CREATE TABLE "attack_profile" (
    "cardId" UUID NOT NULL,
    "buildPoints" INTEGER,
    "baseDamage" INTEGER,

    CONSTRAINT "attack_profile_pkey" PRIMARY KEY ("cardId")
);

-- CreateTable
CREATE TABLE "mugic_profile" (
    "cardId" UUID NOT NULL,
    "tribeId" UUID,
    "cost" VARCHAR(8),
    "costNotes" TEXT,

    CONSTRAINT "mugic_profile_pkey" PRIMARY KEY ("cardId")
);

-- CreateTable
CREATE TABLE "battlegear_profile" (
    "cardId" UUID NOT NULL,
    "isLoyal" BOOLEAN NOT NULL DEFAULT false,
    "isLegendary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "battlegear_profile_pkey" PRIMARY KEY ("cardId")
);

-- CreateTable
CREATE TABLE "location_profile" (
    "cardId" UUID NOT NULL,
    "initiative" VARCHAR(32),

    CONSTRAINT "location_profile_pkey" PRIMARY KEY ("cardId")
);

-- CreateTable
CREATE TABLE "booster" (
    "id" UUID NOT NULL,
    "code" VARCHAR(64) NOT NULL,
    "name" VARCHAR(128) NOT NULL,
    "setId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "booster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booster_card" (
    "id" UUID NOT NULL,
    "boosterId" UUID NOT NULL,
    "cardId" UUID,
    "printId" UUID,
    "quantity" INTEGER,
    "odds" DECIMAL(9,6),

    CONSTRAINT "booster_card_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "card_type_slug_key" ON "card_type"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "tribe_slug_key" ON "tribe"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "rarity_slug_key" ON "rarity"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "element_slug_key" ON "element"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "card_set_code_key" ON "card_set"("code");

-- CreateIndex
CREATE UNIQUE INDEX "card_code_key" ON "card"("code");

-- CreateIndex
CREATE UNIQUE INDEX "card_sourceId_key" ON "card"("sourceId");

-- CreateIndex
CREATE INDEX "card_cardTypeId_idx" ON "card"("cardTypeId");

-- CreateIndex
CREATE INDEX "card_name_idx" ON "card"("name");

-- CreateIndex
CREATE UNIQUE INDEX "card_normalizedName_cardTypeId_key" ON "card"("normalizedName", "cardTypeId");

-- CreateIndex
CREATE INDEX "print_cardId_idx" ON "print"("cardId");

-- CreateIndex
CREATE INDEX "print_setId_idx" ON "print"("setId");

-- CreateIndex
CREATE INDEX "print_rarityId_idx" ON "print"("rarityId");

-- CreateIndex
CREATE UNIQUE INDEX "print_cardId_setId_collectorNumber_key" ON "print"("cardId", "setId", "collectorNumber");

-- CreateIndex
CREATE INDEX "card_element_elementId_idx" ON "card_element"("elementId");

-- CreateIndex
CREATE INDEX "card_energy_elementId_idx" ON "card_energy"("elementId");

-- CreateIndex
CREATE UNIQUE INDEX "card_energy_cardId_elementId_key" ON "card_energy"("cardId", "elementId");

-- CreateIndex
CREATE INDEX "creature_profile_tribeId_idx" ON "creature_profile"("tribeId");

-- CreateIndex
CREATE INDEX "creature_profile_loyalTribeId_idx" ON "creature_profile"("loyalTribeId");

-- CreateIndex
CREATE INDEX "mugic_profile_tribeId_idx" ON "mugic_profile"("tribeId");

-- CreateIndex
CREATE UNIQUE INDEX "booster_code_key" ON "booster"("code");

-- CreateIndex
CREATE INDEX "booster_setId_idx" ON "booster"("setId");

-- CreateIndex
CREATE INDEX "booster_card_boosterId_idx" ON "booster_card"("boosterId");

-- CreateIndex
CREATE INDEX "booster_card_cardId_idx" ON "booster_card"("cardId");

-- CreateIndex
CREATE INDEX "booster_card_printId_idx" ON "booster_card"("printId");

-- CreateIndex
CREATE UNIQUE INDEX "booster_card_boosterId_cardId_printId_key" ON "booster_card"("boosterId", "cardId", "printId");

-- AddForeignKey
ALTER TABLE "card" ADD CONSTRAINT "card_cardTypeId_fkey" FOREIGN KEY ("cardTypeId") REFERENCES "card_type"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print" ADD CONSTRAINT "print_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print" ADD CONSTRAINT "print_setId_fkey" FOREIGN KEY ("setId") REFERENCES "card_set"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "print" ADD CONSTRAINT "print_rarityId_fkey" FOREIGN KEY ("rarityId") REFERENCES "rarity"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_element" ADD CONSTRAINT "card_element_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_element" ADD CONSTRAINT "card_element_elementId_fkey" FOREIGN KEY ("elementId") REFERENCES "element"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_energy" ADD CONSTRAINT "card_energy_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "card_energy" ADD CONSTRAINT "card_energy_elementId_fkey" FOREIGN KEY ("elementId") REFERENCES "element"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creature_profile" ADD CONSTRAINT "creature_profile_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creature_profile" ADD CONSTRAINT "creature_profile_tribeId_fkey" FOREIGN KEY ("tribeId") REFERENCES "tribe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "creature_profile" ADD CONSTRAINT "creature_profile_loyalTribeId_fkey" FOREIGN KEY ("loyalTribeId") REFERENCES "tribe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "attack_profile" ADD CONSTRAINT "attack_profile_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mugic_profile" ADD CONSTRAINT "mugic_profile_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mugic_profile" ADD CONSTRAINT "mugic_profile_tribeId_fkey" FOREIGN KEY ("tribeId") REFERENCES "tribe"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "battlegear_profile" ADD CONSTRAINT "battlegear_profile_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "location_profile" ADD CONSTRAINT "location_profile_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booster" ADD CONSTRAINT "booster_setId_fkey" FOREIGN KEY ("setId") REFERENCES "card_set"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booster_card" ADD CONSTRAINT "booster_card_boosterId_fkey" FOREIGN KEY ("boosterId") REFERENCES "booster"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booster_card" ADD CONSTRAINT "booster_card_cardId_fkey" FOREIGN KEY ("cardId") REFERENCES "card"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booster_card" ADD CONSTRAINT "booster_card_printId_fkey" FOREIGN KEY ("printId") REFERENCES "print"("id") ON DELETE CASCADE ON UPDATE CASCADE;
