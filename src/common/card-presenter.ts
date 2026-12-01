/**
 * The card response shape.
 *
 * One implementation, used by both the card endpoint and the booster endpoint,
 * so that a card's validation cannot differ depending on which endpoint
 * produced it (design D4).
 *
 * The input is a Prisma payload with the relations the card listing already
 * loads. Import-internal columns are dropped here rather than by each caller,
 * so no endpoint can leak them by forgetting.
 */

import { isPlayable } from './card-legality';

export interface PresentedReference {
  slug: string;
  name: string;
}

export interface PresentedPrint {
  id: string;
  collectorNumber: string | null;
  sourceCollectorNumber: string | null;
  set: { code: string; name: string | null; releaseDate: Date | null } | null;
  rarity: {
    slug: string;
    name: string;
    displayName: string;
    colorHex: string | null;
  } | null;
  imageAssetId: string | null;
  thumbAssetId: string | null;
  splashAssetId: string | null;
  imageAltAssetId: string | null;
  imageAlt2AssetId: string | null;
  avatarAssetId: string | null;
  animatedAssetId: string | null;
  imageUrl: string | null;
  imageFullUrl: string | null;
  imageAvatarUrl: string | null;
}

export interface PresentedCreatureProfile {
  tribe: PresentedReference | null;
  courage: number | null;
  power: number | null;
  wisdom: number | null;
  speed: number | null;
  energy: number | null;
  mugicCounters: number | null;
  gender: string | null;
  isBrainwashed: boolean;
  brainwashedEffect: string | null;
  isLoyal: boolean;
  isLegendary: boolean;
}

export interface PresentedAttackProfile {
  buildPoints: number | null;
  baseDamage: number | null;
}

export interface PresentedMugicProfile {
  tribe: PresentedReference | null;
  cost: string | null;
  costNotes: string | null;
}

export interface PresentedBattlegearProfile {
  isLoyal: boolean;
  isLegendary: boolean;
  loyalTribe: PresentedReference | null;
}

export interface PresentedLocationProfile {
  initiative: string | null;
}

export interface PresentedCard {
  id: string;
  code: string;
  name: string;
  cardType: PresentedReference;
  ability: string | null;
  flavorText: string | null;
  artist: string | null;
  exclusive: string | null;
  isUnique: boolean;
  isAnimated: boolean;
  isActive: boolean;
  /**
   * False for concept and prototype cards that were never released: they
   * are shown in the catalogue but cannot be used in a deck (see card-legality).
   */
  isPlayable: boolean;
  elements: PresentedReference[];
  costs?: { element: PresentedReference | null; amount: number }[];
  creatureProfile: PresentedCreatureProfile | null;
  attackProfile: PresentedAttackProfile | null;
  mugicProfile: PresentedMugicProfile | null;
  battlegearProfile: PresentedBattlegearProfile | null;
  locationProfile: PresentedLocationProfile | null;
  prints: PresentedPrint[];
}

export interface CardPresenterOptions {
  /**
   * Restrict the editions listed for the card to those of this set.
   *
   * Inside a booster, only that booster's own edition belongs to the product;
   * the other sets' editions are noise there.
   */
  withinSetId?: string;
}

const reference = (r: any): PresentedReference | null =>
  r ? { slug: r.slug, name: r.name } : null;

/**
 * Presents a card with its attributes, its resolved reference values and its
 * imagery. The import-internal columns — the fingerprint, the canonical name —
 * are never exposed.
 */
export function presentCard(card: any, options: CardPresenterOptions = {}): PresentedCard {
  const { normalizedName, fingerprint, ...rest } = card;

  const prints =
    options.withinSetId === undefined
      ? rest.prints
      : rest.prints.filter((p: any) => p.setId === options.withinSetId);

  return {
    id: rest.id,
    code: rest.code,
    name: rest.name,
    cardType: {
      slug: rest.cardType.slug,
      name: rest.cardType.name,
    },
    ability: rest.ability,
    flavorText: rest.flavorText,
    artist: rest.artist,
    exclusive: rest.exclusive,
    isUnique: rest.isUnique,
    isAnimated: rest.isAnimated,
    isActive: rest.isActive,
    // Judged on every edition of the card, not only those listed here.
    isPlayable: isPlayable({
      name: rest.name,
      prints: rest.prints.map((p: any) => ({ set: p.set ?? null })),
    }),
    elements: rest.elements.map((e: any) => reference(e.element)),
    // Present only for attacks: no cost is not the same as a cost of zero.
    ...(rest.costs.length
      ? {
          costs: rest.costs.map((e: any) => ({
            element: reference(e.element),
            amount: e.amount,
          })),
        }
      : {}),
    creatureProfile: rest.creatureProfile
      ? {
          tribe: reference(rest.creatureProfile.tribe),
          courage: rest.creatureProfile.courage,
          power: rest.creatureProfile.power,
          wisdom: rest.creatureProfile.wisdom,
          speed: rest.creatureProfile.speed,
          energy: rest.creatureProfile.energy,
          mugicCounters: rest.creatureProfile.mugicCounters,
          gender: rest.creatureProfile.gender,
          isBrainwashed: rest.creatureProfile.isBrainwashed,
          brainwashedEffect: rest.creatureProfile.brainwashedEffect,
          isLoyal: rest.creatureProfile.isLoyal,
          isLegendary: rest.creatureProfile.isLegendary,
        }
      : null,
    attackProfile: rest.attackProfile
      ? {
          buildPoints: rest.attackProfile.buildPoints,
          baseDamage: rest.attackProfile.baseDamage,
        }
      : null,
    mugicProfile: rest.mugicProfile
      ? {
          tribe: reference(rest.mugicProfile.tribe),
          cost: rest.mugicProfile.cost,
          costNotes: rest.mugicProfile.costNotes,
        }
      : null,
    battlegearProfile: rest.battlegearProfile
      ? {
          isLoyal: rest.battlegearProfile.isLoyal,
          isLegendary: rest.battlegearProfile.isLegendary,
          loyalTribe: reference(rest.battlegearProfile.loyalTribe),
        }
      : null,
    locationProfile: rest.locationProfile
      ? { initiative: rest.locationProfile.initiative }
      : null,
    prints: prints
      .map((p: any) => ({
        id: p.id,
        collectorNumber: p.collectorNumber,
        sourceCollectorNumber: p.sourceCollectorNumber,
        set: p.set
          ? { code: p.set.code, name: p.set.name, releaseDate: p.set.releaseDate }
          : null,
        rarity: p.rarity
          ? {
              slug: p.rarity.slug,
              name: p.rarity.name,
              displayName: p.rarity.displayName,
              colorHex: p.rarity.colorHex,
            }
          : null,
        // The opaque source asset ids are exposed alongside the URLs, so the
        // later S3 migration can map one to the other without a second query.
        imageAssetId: p.imageAssetId,
        thumbAssetId: p.thumbAssetId,
        splashAssetId: p.splashAssetId,
        imageAltAssetId: p.imageAltAssetId,
        imageAlt2AssetId: p.imageAlt2AssetId,
        avatarAssetId: p.avatarAssetId,
        animatedAssetId: p.animatedAssetId,
        imageUrl: p.imageUrl,
        imageFullUrl: p.imageFullUrl,
        imageAvatarUrl: p.imageAvatarUrl,
      }))
      .sort((a: PresentedPrint, b: PresentedPrint) =>
        (a.collectorNumber ?? '').localeCompare(b.collectorNumber ?? ''),
      ),
  };
}
