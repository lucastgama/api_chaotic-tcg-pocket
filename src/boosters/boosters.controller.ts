import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { BoostersService } from './boosters.service';
import type { BoosterQueryDto } from './dto/boosters-query.dto';

@Controller('boosters')
export class BoostersController {
  constructor(private readonly boostersService: BoostersService) {}

  @Get()
  list(@Query() query: BoosterQueryDto) {
    return this.boostersService.list(query);
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string, @Query() query: BoosterQueryDto) {
    return this.boostersService.findOne(id, query);
  }
}
