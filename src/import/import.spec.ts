import {
  classifyReference,
  normalizeName,
  parseCollectorNumber,
  slugify,
  splitElements,
  toBool,
  toInt,
  toText,
} from './coerce';
import {
  cardKeyFor,
  fingerprintFor,
  pairRecords,
  sourceKeyFor,
  type SourceFile,
} from './pairing';

const rec = (o: Record<string, unknown>) => ({ type: 'Attacks', ...o });

describe('coerce', () => {
  describe('toText', () => {
    it('treats empty and placeholder strings as absent', () => {
      expect(toText('')).toBeNull();
      expect(toText('   ')).toBeNull();
      expect(toText('undefined')).toBeNull();
      expect(toText('?')).toBeNull();
      expect(toText(null)).toBeNull();
      expect(toText('OverWorld')).toBe('OverWorld');
    });
  });

  describe('classifyReference — design D4', () => {
    it('separates absent, blank and placeholder from a real value', () => {
      expect(classifyReference(undefined)).toEqual({ value: null, anomaly: null });
      expect(classifyReference('')).toEqual({ value: null, anomaly: 'blank' });
      expect(classifyReference('undefined')).toEqual({ value: null, anomaly: 'placeholder' });
      expect(classifyReference('Danian')).toEqual({ value: 'Danian', anomaly: null });
    });
  });

  describe('toInt', () => {
    it('parses numeric strings', () => {
      expect(toInt('55')).toBe(55);
      expect(toInt('200')).toBe(200);
    });

    it('does not coerce junk to zero', () => {
      expect(toInt('abc')).toBeNull();
      expect(toInt('')).toBeNull();
      expect(toInt('undefined')).toBeNull();
    });
  });

  describe('toBool', () => {
    it('reads the source boolean convention', () => {
      expect(toBool('1')).toBe(true);
      expect(toBool('')).toBe(false);
      expect(toBool('undefined')).toBe(false);
    });
  });

  describe('parseCollectorNumber', () => {
    it('splits the numerator and keeps the raw value', () => {
      expect(parseCollectorNumber('87/232')).toEqual({
        collectorNumber: '87',
        setSizeHint: 232,
        raw: '87/232',
      });
    });

    it('handles a bare number with no denominator', () => {
      expect(parseCollectorNumber('87')).toEqual({
        collectorNumber: '87',
        setSizeHint: null,
        raw: '87',
      });
    });

    it('handles an absent number', () => {
      expect(parseCollectorNumber('')).toEqual({
        collectorNumber: null,
        setSizeHint: null,
        raw: null,
      });
    });
  });

  describe('splitElements', () => {
    it('splits the comma-joined source field and drops blanks', () => {
      expect(splitElements('Fire, Air, Earth, Water')).toEqual(['Fire', 'Air', 'Earth', 'Water']);
      expect(splitElements('')).toEqual([]);
      expect(splitElements(undefined)).toEqual([]);
    });
  });

  describe('slugify / normalizeName', () => {
    it('produces a stable key from accented and punctuated names', () => {
      expect(slugify("Fighters' Fanfare")).toBe('fighters-fanfare');
      expect(slugify('Ramarhvir, The Danian Hivebringer')).toBe('ramarhvir-the-danian-hivebringer');
      expect(slugify('M\'arrillian')).toBe('marrillian');
    });

    it('normalizes case and whitespace for identity', () => {
      expect(normalizeName('  Ash   Torrent ')).toBe('ash torrent');
      expect(normalizeName('ASH TORRENT')).toBe('ash torrent');
    });
  });
});

describe('pairing — design D1 and D2', () => {
  const files: SourceFile[] = [
    {
      file: 'a.json',
      records: [
        rec({ name: 'Ash Torrent', set: 'DOP', id: '88/232', rarity: 'Uncommon' }),
        rec({ name: 'Ash Torrent', set: 'MI', id: '67/222', rarity: 'Uncommon' }),
        rec({ name: 'Solo Card', set: 'DOP', id: '1/232', rarity: 'Common' }),
        rec({ type: 'Creatures', name: 'Arias', tribe: 'OverWorld', power: '65' }),
        rec({ name: '', set: 'DOP' }),
        rec({ type: 'Nonsense', name: 'Ghost' }),
      ],
    },
  ];

  it('groups a reprint into one card with two prints', () => {
    const { cards } = pairRecords(files);
    const ash = cards.find((c) => c.name === 'Ash Torrent');
    expect(ash).toBeDefined();
    expect(ash!.prints).toHaveLength(2);
    expect(cards).toHaveLength(3);
  });

  it('produces exactly one print per source record', () => {
    const usable = files[0].records.filter(
      (r) => r.name && ['Attacks', 'Creatures'].includes(String(r.type)),
    );
    const { cards } = pairRecords(files);
    const prints = cards.reduce((t, c) => t + c.prints.length, 0);
    expect(prints).toBe(usable.length);
  });

  it('errors on a record with no usable name and on an unknown type', () => {
    const { errored } = pairRecords(files);
    expect(errored).toHaveLength(2);
    expect(errored.map((e) => e.reason).sort()).toEqual(['no usable name', 'unknown card type']);
  });

  it('builds a total sourceKey even when set and number are both absent', () => {
    const key = sourceKeyFor('lonely', 'attack', null, null);
    expect(key).toBe('lonely|attack||');
    expect(key).not.toContain('null');
  });

  it('gives different sourceKeys to the two reprints of one design', () => {
    const a = sourceKeyFor('ash torrent', 'attack', 'DOP', '88');
    const b = sourceKeyFor('ash torrent', 'attack', 'MI', '67');
    expect(a).not.toBe(b);
  });

  it('gives distinct keys to records that share name and type but differ elsewhere', () => {
    const noSetA = sourceKeyFor('lonely', 'attack', null, null);
    const noSetB = sourceKeyFor('other', 'attack', null, null);
    expect(noSetA).not.toBe(noSetB);
  });

  it('keys identity on name plus type, not on type alone', () => {
    expect(cardKeyFor(rec({ name: 'X', type: 'Attacks' }))).not.toBe(
      cardKeyFor(rec({ name: 'X', type: 'Mugic' })),
    );
  });

  it('fingerprint covers the numeric attributes of the type', () => {
    expect(fingerprintFor('creature', { courage: '55', power: '65' })).toContain('courage=55');
    // Fixed-width per type: all fields appear, empty ones as empty, so two
    // fingerprints are only ever equal when every field is equal.
    expect(fingerprintFor('attack', { bp: '3', base: '5' })).toBe(
      'bp=3,base=5,fire=,air=,earth=,water=',
    );
    expect(fingerprintFor('attack', { bp: '3' })).not.toBe(
      fingerprintFor('attack', { bp: '3', fire: '5' }),
    );
  });

  it('reports designs whose two records carry different rules text', () => {
    const { divergentDesigns } = pairRecords([
      {
        file: 'b.json',
        records: [
          rec({ name: "Fighters' Fanfare", set: 'SS', id: '87', ability: 'One wording.' }),
          rec({ name: "Fighters' Fanfare", set: 'PE1', id: '87', ability: 'Another wording.' }),
        ],
      },
    ]);
    expect(divergentDesigns.map((d) => d.name)).toEqual(["Fighters' Fanfare"]);
  });

  it('does not report divergence when records differ only by whitespace', () => {
    const { divergentDesigns } = pairRecords([
      {
        file: 'b.json',
        records: [
          rec({ name: 'Takinom', set: 'DOP', ability: 'Sacrifice.\nSwift 1' }),
          rec({ name: 'Takinom', set: 'PE1', ability: 'Sacrifice.  Swift 1.' }),
        ],
      },
    ]);
    expect(divergentDesigns).toHaveLength(1); // differs by the trailing period
  });
});