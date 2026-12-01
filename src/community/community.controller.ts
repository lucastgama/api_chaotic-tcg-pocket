import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { CommunityService } from './community.service';
import type { CommunityQueryDto } from './dto/community-query.dto';

/**
 * What the community shares.
 *
 * Only public decks are ever visible here. The routes are open to anybody:
 * a deck that was made public is public.
 */
@Controller('community')
export class CommunityController {
  constructor(private readonly community: CommunityService) {}

  /** The public decks, with a summary of each and never its composition. */
  @Get('decks')
  async list(@Query() query: CommunityQueryDto) {
    return this.community.list(query ?? {});
  }

  /** One public deck, with its composition and its owner. */
  @Get('decks/:id')
  async findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.community.findOne(id);
  }
}
