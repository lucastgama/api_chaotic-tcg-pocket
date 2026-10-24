import {
  Body,
  Controller,
  Get,
  Patch,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../common/auth/current-user.decorator';
import { normalizeName } from '../common/input';
import { presentDeckSummary } from '../common/deck-presenter';
import { presentUser } from '../common/user-presenter';
import { UsersService } from './users.service';
import { parseUpdateProfile, type UpdateProfileDto } from './dto/users.dto';

/**
 * The profile of the caller.
 *
 * Every route here works on the identity the credential carries, and on
 * nothing else: there is no identifier of the user in the path, so there is
 * no way to ask for somebody else's profile (design D11).
 */
@Controller('users')
@UseGuards(JwtAuthGuard)
export class UsersController {
  constructor(private readonly users: UsersService) {}

  /** The profile of the calling user. */
  @Get('me')
  async me(@CurrentUser() user: AuthenticatedUser) {
    const record = await this.users.requireById(user.id);
    return presentUser(record);
  }

  /**
   * Changes the profile of the calling user.
   *
   * A password field is ignored, so the stored password does not change
   * through this route.
   */
  @Patch('me')
  async updateMe(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: UpdateProfileDto,
  ) {
    const input = parseUpdateProfile(body ?? {});

    // The name and the address have to be free before anything is written,
    // so a rejected update leaves the profile exactly as it was.
    if (input.username !== undefined) {
      await this.users.assertUsernameAvailable(
        normalizeName(input.username),
        user.id,
      );
    }
    if (input.email !== undefined) {
      await this.users.assertEmailAvailable(normalizeName(input.email), user.id);
    }

    const record = await this.users.updateProfile(user.id, input);
    return presentUser(record);
  }

  /**
   * The decks the calling user owns.
   *
   * The private ones are included: this is the owner's own list.
   */
  @Get('me/decks')
  async myDecks(@CurrentUser() user: AuthenticatedUser) {
    const decks = await this.users.listDecks(user.id);
    return { data: decks.map((deck) => presentDeckSummary(deck)) };
  }
}
