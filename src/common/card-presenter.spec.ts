import { presentCard } from './card-presenter';

/**
 * A card payload shaped like the one the card listing loads: the relations
 * present, and the import-internal columns present so the test can assert they
 * are dropped.
 */
function cardFixture(overrides: Record<string, unknown> = {}) {
  return {
    id: 'card-1',
    code: 'creature-arias',
    name: 'Arias',
    normalizedName: 'arias',
    fingerprint: 'courage=55,power=65,wisdom=30,speed=55,energy=50,mugicability=0',
    ability: 'Sacrifice.',
    flavorText: null,
    artist: 'Emilio Lopez',
    exclusive: null,
    isUnique: false,
    isAnimated: false,
    isActive: true,
    cardType: { id: 'ct-1', slug: 'creature', name: 'Creatures' },
    elements: [{ element: { id: 'e-1', slug: 'fire', name: 'Fire' } }],
    costs: [],
    creatureProfile: {
      tribe: { id: 't-1', slug: 'overworld', name: 'OverWorld' },
      courage: 55,
      power: 65,
      wisdom: 30,
      speed: 55,
      energy: 50,
      mugicCounters: 0,
      gender: null,
      isBrainwashed: false,
      brainwashedEffect: null,
      isLoyal: false,
      isLegendary: false,
    },
    attackProfile: null,
    mugicProfile: null,
    battlegearProfile: null,
    locationProfile: null,
    prints: [
      {
        id: 'print-dop',
        setId: 'set-dop',
        collectorNumber: '88',
        sourceCollectorNumber: '88/232',
        set: { code: 'DOP', name: null, releaseDate: null },
        rarity: {
          slug: 'uncommon',
          name: 'Uncommon',
          displayName: 'Uncommon',
          colorHex: '#4A90D9',
        },
        imageAssetId: 'a-1',
        thumbAssetId: 't-1',
        splashAssetId: 's-1',
        imageAltAssetId: null,
        imageAlt2AssetId: null,
        avatarAssetId: null,
        animatedAssetId: null,
        imageUrl: 'https://i.imgur.com/dop.png',
        imageFullUrl: null,
        imageAvatarUrl: null,
      },
      {
        id: 'print-mi',
        setId: 'set-mi',
        collectorNumber: '67',
        sourceCollectorNumber: '67/222',
        set: { code: 'MI', name: null, releaseDate: null },
        rarity: {
          slug: 'uncommon',
          name: 'Uncommon',
          displayName: 'Uncommon',
          colorHex: '#4A90D9',
        },
        imageAssetId: 'a-2',
        thumbAssetId: 't-2',
        splashAssetId: 's-2',
        imageAltAssetId: null,
        imageAlt2AssetId: null,
        avatarAssetId: null,
        animatedAssetId: null,
        imageUrl: 'https://i.imgur.com/mi.png',
        imageFullUrl: null,
        imageAvatarUrl: null,
      },
    ],
    ...overrides,
  };
}

describe('card presenter', () => {
  describe('reference values', () => {
    it('resolves references to their registered display values', () => {
      const card = presentCard(cardFixture());

      expect(card.cardType).toEqual({ slug: 'creature', name: 'Creatures' });
      expect(card.elements).toEqual([{ slug: 'fire', name: 'Fire' }]);
      expect(card.creatureProfile!.tribe).toEqual({
        slug: 'overworld',
        name: 'OverWorld',
      });
      expect(card.prints[0].rarity).toEqual({
        slug: 'uncommon',
        name: 'Uncommon',
        displayName: 'Uncommon',
        colorHex: '#4A90D9',
      });
      // Editions are ordered by collector number, so the MI edition (#67)
      // precedes the DOP one (#88).
      expect(card.prints[0].set).toEqual({
        code: 'MI',
        name: null,
        releaseDate: null,
      });
    });

    it('presents a missing reference as null rather than omitting it', () => {
      const card = presentCard(
        cardFixture({
          elements: [],
          creatureProfile: {
            tribe: null,
            courage: 1,
            power: 2,
            wisdom: 3,
            speed: 4,
            energy: 5,
            mugicCounters: 0,
            gender: null,
            isBrainwashed: false,
            brainwashedEffect: null,
            isLoyal: false,
            isLegendary: false,
          },
        }),
      );
      expect(card.elements).toEqual([]);
      expect(card.creatureProfile!.tribe).toBeNull();
    });
  });

  describe('import-internal columns', () => {
    it('never exposes the fingerprint, the canonical name or a source key', () => {
      const body = JSON.stringify(presentCard(cardFixture()));
      expect(body).not.toContain('fingerprint');
      expect(body).not.toContain('normalizedName');
      expect(body).not.toContain('sourceKey');
      // The values themselves are gone too, not just the keys.
      expect(body).not.toContain('courage=55,power=65');
    });

    it('does not expose a print source key', () => {
      const card = presentCard(
        cardFixture({
          prints: [
            {
              ...cardFixture().prints[0],
              sourceKey: 'arias|creature|dop|88',
            },
          ],
        }),
      );
      expect(JSON.stringify(card)).not.toContain('sourceKey');
      expect(JSON.stringify(card)).not.toContain('arias|creature|dop|88');
    });
  });

  describe('edition narrowing', () => {
    it('lists every edition by default', () => {
      const card = presentCard(cardFixture());
      expect(card.prints).toHaveLength(2);
      // Ordered by collector number: MI is #67, DOP is #88.
      expect(card.prints.map((p) => p.set!.code)).toEqual(['MI', 'DOP']);
    });

    it('limits the editions to one set when asked', () => {
      const card = presentCard(cardFixture(), { withinSetId: 'set-mi' });
      expect(card.prints).toHaveLength(1);
      expect(card.prints[0].set!.code).toBe('MI');
      expect(card.prints[0].collectorNumber).toBe('67');
    });

    it('lists no edition for a set the card is not in', () => {
      const card = presentCard(cardFixture(), { withinSetId: 'set-pe1' });
      expect(card.prints).toEqual([]);
    });

    it('keeps the rest of the card intact while narrowing', () => {
      const narrowed = presentCard(cardFixture(), { withinSetId: 'set-mi' });
      const full = presentCard(cardFixture());
      expect(narrowed.id).toBe(full.id);
      expect(narrowed.name).toBe(full.name);
      expect(narrowed.cardType).toEqual(full.cardType);
      expect(narrowed.creatureProfile).toEqual(full.creatureProfile);
    });
  });

  describe('type-relevant attributes', () => {
    it('includes the cost only when the card has one', () => {
      const attack = presentCard(
        cardFixture({
          cardType: { id: 'ct-2', slug: 'attack', name: 'Attacks' },
          creatureProfile: null,
          attackProfile: { buildPoints: 3, baseDamage: 50 },
          costs: [{ element: { id: 'e-2', slug: 'fire', name: 'Fire' }, amount: 2 }],
        }),
      );
      expect(attack.costs).toEqual([
        { element: { slug: 'fire', name: 'Fire' }, amount: 2 },
      ]);
      expect(attack.attackProfile).toEqual({ buildPoints: 3, baseDamage: 50 });

      // No cost is not the same as a cost of zero, so the key is absent rather
      // than present with a zero amount.
      const creature = presentCard(cardFixture());
      expect(creature.costs).toBeUndefined();
    });

    it('presents a creature as distinguishable from an attack', () => {
      const creature = presentCard(cardFixture());
      const attack = presentCard(
        cardFixture({
          cardType: { id: 'ct-2', slug: 'attack', name: 'Attacks' },
          creatureProfile: null,
          attackProfile: { buildPoints: 3, baseDamage: 50 },
        }),
      );
      expect(creature.creatureProfile).not.toBeNull();
      expect(creature.attackProfile).toBeNull();
      expect(attack.creatureProfile).toBeNull();
      expect(attack.attackProfile).not.toBeNull();
    });
  });
});
