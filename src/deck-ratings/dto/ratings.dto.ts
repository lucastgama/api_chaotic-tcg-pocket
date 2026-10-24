import { BadRequestException } from '@nestjs/common';

/**
 * The body of a rating.
 */
export interface RatingDto {
  score?: unknown;
}

export interface RatingInput {
  score: number;
}

/** The lowest score a rating may carry. */
export const MIN_SCORE = 1;

/** The highest score a rating may carry. */
export const MAX_SCORE = 5;

/**
 * Validates a rating.
 *
 * The score is a whole number from one to five. A number that is not a whole
 * number is refused rather than rounded: a score of 3.7 is not a rating.
 */
export function parseRating(raw: RatingDto): RatingInput {
  const { score } = raw ?? {};

  if (score === undefined || score === null || score === '') {
    throw new BadRequestException("Field 'score' is required");
  }

  const value = typeof score === 'number' ? score : Number(score);
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new BadRequestException("Field 'score' must be a whole number");
  }
  if (value < MIN_SCORE || value > MAX_SCORE) {
    throw new BadRequestException(
      `Field 'score' must be between ${MIN_SCORE} and ${MAX_SCORE}`,
    );
  }

  return { score: value };
}
