import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  JwtAuthGuard,
  OptionalJwtAuthGuard,
} from '../common/auth/jwt-auth.guard';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../common/auth/current-user.decorator';
import { DeckRatingsService } from './deck-ratings.service';
import type { RatingDto } from './dto/ratings.dto';

/**
 * The ratings of a deck.
 *
 * The route stays under `/decks/:id` because that is where the resource it
 * acts on lives (design D21).
 */
@Controller('decks/:id/ratings')
export class DeckRatingsController {
  constructor(private readonly ratings: DeckRatingsService) {}

  /**
   * The score of a deck.
   *
   * Open to anybody: the average, the count and the distribution are not about
   * one person. The caller's own rating is reported when there is one.
   */
  @Get()
  @UseGuards(OptionalJwtAuthGuard)
  async read(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user?: AuthenticatedUser,
  ) {
    return this.ratings.read(id, user?.id);
  }

  /** Rates a deck, or changes the caller's rating of it. */
  @Put()
  @UseGuards(JwtAuthGuard)
  async rate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RatingDto,
  ) {
    return this.ratings.rate(id, user.id, body ?? {});
  }

  /** Withdraws the caller's rating of a deck. */
  @Delete()
  @UseGuards(JwtAuthGuard)
  @HttpCode(204)
  async withdraw(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.ratings.withdraw(id, user.id);
  }
}
