import { Module } from '@nestjs/common';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

/**
 * The accounts of the people who use the product.
 *
 * The module is exported so that the authentication module can create a user
 * through the same service, instead of writing to the table itself.
 */
@Module({
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
