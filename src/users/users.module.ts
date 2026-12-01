import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { GoogleTokenVerifier } from '../common/auth/google-token.verifier';

/**
 * The accounts of the people who use the product.
 *
 * The module is exported so that the authentication module can create a user
 * through the same service, instead of writing to the table itself.
 */
@Module({
  controllers: [UsersController],
  // The Google verifier lives here because both sign-in (auth module) and
  // account deletion (this module) check Google ID tokens.
  providers: [UsersService, GoogleTokenVerifier],
  exports: [UsersService, GoogleTokenVerifier],
})
export class UsersModule {}
