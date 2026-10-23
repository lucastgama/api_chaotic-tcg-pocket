import { Controller, Get, Param, Query } from '@nestjs/common';
import { CardsService } from './cards.service';
import type { CardQueryDto } from './dto/cards-query.dto';

@Controller('cards')
export class CardsController {
  constructor(private readonly cardsService: CardsService) {}

  @Get()
  list(@Query() query: CardQueryDto) {
    return this.cardsService.list(query);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.cardsService.findOne(id);
  }
}
