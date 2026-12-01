import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../common/auth/current-user.decorator';
import { DecksService } from './decks.service';
import type {
  CompositionDto,
  CreateDeckDto,
  UpdateDeckDto,
} from './dto/decks.dto';

/**
 * The decks of the authenticated user.
 *
 * Every route acts on the deck the path names and on the identity the
 * credential carries; neither is ever taken from the body (design D11).
 */
@Controller('decks')
@UseGuards(JwtAuthGuard)
export class DecksController {
  constructor(private readonly decks: DecksService) {}

  /** Creates a deck for the calling user. */
  @Post()
  async create(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: CreateDeckDto,
  ) {
    return this.decks.create(user.id, body ?? {});
  }

  /** Reads a deck the caller may see. */
  @Get(':id')
  async findOne(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.decks.findOne(id, user.id);
  }

  /** Changes a deck the caller owns. */
  @Patch(':id')
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateDeckDto,
  ) {
    return this.decks.update(id, user.id, body ?? {});
  }

  /** Deletes a deck the caller owns. */
  @Delete(':id')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<void> {
    await this.decks.remove(id, user.id);
  }

  /** Replaces the whole composition of a deck the caller owns. */
  @Put(':id/cards')
  async replaceComposition(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: CompositionDto,
  ) {
    return this.decks.replaceComposition(id, user.id, body ?? {});
  }
}
