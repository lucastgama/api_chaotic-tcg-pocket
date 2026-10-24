-- The official rules of every format give a deck exactly ten Location cards, so
-- the number of locations a deck may hold is a limit of its format, like the
-- number of creatures or of attacks.
--
-- The column is added in three steps so that it ends up NOT NULL without a
-- default: the schema holds no default, and a default here would be a rule
-- value living in the database instead of in the seed.
ALTER TABLE "deck_format_rule" ADD COLUMN "maxLocations" INTEGER;

UPDATE "deck_format_rule" SET "maxLocations" = 10;

ALTER TABLE "deck_format_rule" ALTER COLUMN "maxLocations" SET NOT NULL;
