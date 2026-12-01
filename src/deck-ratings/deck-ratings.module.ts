import { Module } from '@nestjs/common';
import { DeckRatingsController } from './deck-ratings.controller';
import { DeckRatingsService } from './deck-ratings.service';
import { NotificationsModule } from '../notifications/notifications.module';

/**
 * The ratings of a deck.
 *
 * The module implements the community capability: a rating is feedback about
 * a deck that is shared, and the community listing is what consumes the
 * aggregate of these rows.
 */
@Module({
  imports: [NotificationsModule],
  controllers: [DeckRatingsController],
  providers: [DeckRatingsService],
  exports: [DeckRatingsService],
})
export class DeckRatingsModule {}
