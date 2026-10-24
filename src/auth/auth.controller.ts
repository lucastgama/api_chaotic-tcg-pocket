import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import {
  parseLogin,
  parseRegister,
  type LoginDto,
  type RegisterDto,
} from './dto/auth.dto';

/**
 * Registration and login.
 *
 * Both routes are guarded by the throttle, and the throttle counts them
 * together: an attacker must not be able to double the guesses by splitting
 * them between the two routes (design D20).
 */
@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  /** Creates an account and signs a credential for it. */
  @Post('register')
  async register(@Body() body: RegisterDto) {
    const input = parseRegister(body ?? {});
    return this.auth.register(input);
  }

  /** Signs a credential for a registered user. */
  @Post('login')
  @HttpCode(200)
  async login(@Body() body: LoginDto) {
    const input = parseLogin(body ?? {});
    return this.auth.login(input);
  }
}
