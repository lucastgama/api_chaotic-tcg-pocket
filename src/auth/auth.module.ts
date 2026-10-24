import { Global, Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { TOKEN_OPTIONS, tokenOptions } from '../common/auth/token.config';
import {
  AUTH_THROTTLE_NAME,
  authThrottleKey,
  authThrottleOptions,
} from '../common/auth/throttle';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';

/**
 * The authentication module.
 *
 * It registers the signing key and hands the token service to the whole
 * application, so that the guard in `src/common/auth` can verify a credential
 * from any module without each of them importing this one.
 *
 * The module is global because the key belongs to the application rather than
 * to a single feature: the users, decks, ratings and community modules all
 * need to know who is calling.
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      global: true,
      useFactory: () => {
        const options = tokenOptions();
        return {
          secret: options.secret,
          signOptions: { expiresIn: options.expiresInSeconds },
        };
      },
    }),
    // The throttle that guards the authentication routes. It is registered
    // here, next to the routes it guards, and not in the application module,
    // so that it is obvious which routes it covers.
    ThrottlerModule.forRoot([
      {
        name: AUTH_THROTTLE_NAME,
        ...authThrottleOptions(),
        // The key leaves the route handler out, so registration and login
        // count against the same budget.
        generateKey: authThrottleKey,
      },
    ]),
    UsersModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    {
      provide: TOKEN_OPTIONS,
      useFactory: () => tokenOptions(),
    },
  ],
  exports: [JwtModule, TOKEN_OPTIONS],
})
export class AuthModule {}
