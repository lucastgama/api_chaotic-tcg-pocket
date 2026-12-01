import { BadRequestException } from '@nestjs/common';
import { optionalText, requiredInteger, requiredText } from '../../common/input';

/**
 * The body of a deck.
 *
 * The owner is not among the fields: it comes from the credential, always
 * (design D11). A body that names an owner is not read at all.
 */

export interface CreateDeckDto {
  name?: unknown;
  description?: unknown;
  format?: unknown;
  visibility?: unknown;
  ownerId?: unknown;
}

export interface UpdateDeckDto {
  name?: unknown;
  description?: unknown;
  format?: unknown;
  visibility?: unknown;
}

export interface DeckInput {
  name: string;
  description?: string;
  /** The slug of the format. */
  format: string;
  /** `private` or `public`. */
  visibility: string;
}

/** The longest a deck name may be. */
export const MAX_DECK_NAME_LENGTH = 120;

/** The longest a deck description may be. */
export const MAX_DECK_DESCRIPTION_LENGTH = 5_000;

/** The visibilities a deck may carry. */
export const DECK_VISIBILITIES = ['private', 'public'] as const;

/**
 * Validates the creation of a deck.
 *
 * The visibility is optional and defaults to `private`: a deck that nobody
 * asked to share is not shared.
 */
export function parseCreateDeck(raw: CreateDeckDto): DeckInput {
  const name = requiredText(raw.name, 'name', { max: MAX_DECK_NAME_LENGTH });
  const description = optionalText(raw.description, 'description', {
    max: MAX_DECK_DESCRIPTION_LENGTH,
  });
  const format = requiredText(raw.format, 'format', { max: 64 });
  const visibility = parseVisibility(raw.visibility);

  const input: DeckInput = { name, format, visibility };
  if (description !== undefined) input.description = description;
  return input;
}

/**
 * Validates a change to a deck.
 *
 * A field that is absent keeps its stored value, so a change never clears a
 * field by accident.
 */
export function parseUpdateDeck(raw: UpdateDeckDto): Partial<DeckInput> {
  const input: Partial<DeckInput> = {};

  if (raw.name !== undefined && raw.name !== null) {
    input.name = requiredText(raw.name, 'name', { max: MAX_DECK_NAME_LENGTH });
  }

  if (raw.description !== undefined) {
    const description = optionalText(raw.description, 'description', {
      max: MAX_DECK_DESCRIPTION_LENGTH,
    });
    if (description === undefined) {
      // An empty description clears the one that was there.
      input.description = '';
    } else {
      input.description = description;
    }
  }

  if (raw.format !== undefined && raw.format !== null) {
    input.format = requiredText(raw.format, 'format', { max: 64 });
  }

  if (raw.visibility !== undefined && raw.visibility !== null) {
    input.visibility = parseVisibility(raw.visibility);
  }

  return input;
}

/**
 * Validates a visibility.
 *
 * A value the system does not know is refused by name: it is a mistake the
 * caller can correct, not something to be silently corrected here.
 */
export function parseVisibility(raw: unknown): string {
  if (raw === undefined || raw === null || raw === '') return 'private';
  if (typeof raw !== 'string') {
    throw new BadRequestException("Field 'visibility' must be a string");
  }
  const value = raw.trim().toLowerCase();
  if (!(DECK_VISIBILITIES as readonly string[]).includes(value)) {
    throw new BadRequestException(
      `Field 'visibility' must be one of: ${DECK_VISIBILITIES.join(', ')}`,
    );
  }
  return value;
}

// --- The composition ---------------------------------------------------------

export interface CompositionDto {
  cards?: unknown;
}

export interface CompositionEntry {
  /** The identifier of the card design. */
  cardId: string;
  /** How many copies of it the deck holds. */
  quantity: number;
  /** The order the entry is shown in. */
  position: number;
}

/** The most copies of one card a deck may ask for, before the format's rule. */
export const MAX_QUANTITY_PER_CARD = 100;

/**
 * The most entries a composition may carry, before the format's rules. Far
 * above any real deck; it only stops a body built to make the server check
 * thousands of entries.
 */
export const MAX_COMPOSITION_ENTRIES = 500;

/**
 * Validates a composition.
 *
 * The entries are read in full before anything is checked against the
 * catalogue, so a malformed entry is refused on its own terms.
 */
export function parseComposition(raw: CompositionDto): CompositionEntry[] {
  const cards = raw?.cards;
  if (cards === undefined || cards === null) return [];
  if (!Array.isArray(cards)) {
    throw new BadRequestException("Field 'cards' must be an array");
  }
  if (cards.length > MAX_COMPOSITION_ENTRIES) {
    throw new BadRequestException(
      `Field 'cards' must hold at most ${MAX_COMPOSITION_ENTRIES} entries`,
    );
  }

  return cards.map((entry, index) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new BadRequestException(`Field 'cards[${index}]' must be an object`);
    }
    const { cardId, quantity, position } = entry as {
      cardId?: unknown;
      quantity?: unknown;
      position?: unknown;
    };

    const id = requiredText(cardId, `cards[${index}].cardId`, { max: 64 });
    const copies = requiredInteger(quantity, `cards[${index}].quantity`, {
      min: 1,
      max: MAX_QUANTITY_PER_CARD,
    });
    // The position is optional: the order the entries were sent in is the
    // order they are shown in.
    const where =
      position === undefined || position === null
        ? index
        : requiredInteger(position, `cards[${index}].position`, {
            min: 0,
            max: 10_000,
          });

    return { cardId: id, quantity: copies, position: where };
  });
}
