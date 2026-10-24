import { Module } from '@nestjs/common';
import { CommunityController } from './community.controller';
import { CommunityService } from './community.service';

/**
 * The community listing.
 *
 * The module reads the public decks and their ratings. It has no route of its
 * own for the ratings: those live under the deck they belong to.
 */
@Module({
  controllers: [CommunityController],
  providers: [CommunityService],
})
export class CommunityModule {}
