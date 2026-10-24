import { Module } from '@nestjs/common';
import { DeckRulesService } from './deck-rules.service';
import { DecksController } from './decks.controller';
import { DecksService } from './decks.service';

/**
 * The deck builder.
 *
 * The module holds the decks a person owns and the rules a composition has
 * to satisfy. The rules service is exported because the ratings and the
 * community endpoints read the same formats.
 */
@Module({
  controllers: [DecksController],
  providers: [DecksService, DeckRulesService],
  exports: [DecksService, DeckRulesService],
})
export class DecksModule {}
