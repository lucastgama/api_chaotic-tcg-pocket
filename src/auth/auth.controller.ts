import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { AccountThrottlerGuard } from '../common/auth/throttle';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import {
  CurrentUser,
  type AuthenticatedUser,
} from '../common/auth/current-user.decorator';
import { AuthService } from './auth.service';
import {
  parseGoogleLogin,
  parseLogin,
  parseRegister,
  type GoogleLoginDto,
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
@UseGuards(AccountThrottlerGuard)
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

  /**
   * Signs in with Google: takes `{ idToken }` from Google Sign-In on the
   * device and returns the same credential as the password login.
   */
  @Post('google')
  @HttpCode(200)
  async google(@Body() body: GoogleLoginDto) {
    const { idToken } = parseGoogleLogin(body ?? {});
    return this.auth.loginWithGoogle(idToken);
  }

  /**
   * Signs out everywhere: every credential of the caller stops working,
   * including the one sent with this request.
   */
  @Post('logout')
  @HttpCode(204)
  @UseGuards(JwtAuthGuard)
  async logout(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    await this.auth.logout(user.id);
  }
}
