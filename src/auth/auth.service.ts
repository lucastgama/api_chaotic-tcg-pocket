import {
  ConflictException,
  Inject,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { normalizeName } from '../common/input';
import { hashPassword, verifyPassword } from '../common/auth/password';
import { TOKEN_OPTIONS, type TokenOptions } from '../common/auth/token.config';
import { UsersService } from '../users/users.service';
import { GoogleTokenVerifier } from '../common/auth/google-token.verifier';
import {
  parseLogin,
  parseRegister,
  type LoginDto,
  type RegisterDto,
} from './dto/auth.dto';

/**
 * The result of a successful registration or login.
 *
 * The credential is signed, not opaque: it carries the identifier of the
 * user and nothing that reveals the password (design D8).
 */
export interface AuthResult {
  accessToken: string;
  tokenType: 'Bearer';
  /** How long the credential lasts, in seconds. */
  expiresIn: number;
  user: {
    id: string;
    username: string;
    email: string;
    deckCount: number;
    createdAt: Date;
  };
}

/**
 * Registration and login.
 *
 * The module owns the credential; the account belongs to the users module.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly jwt: JwtService,
    private readonly google: GoogleTokenVerifier,
    // The options are an interface, so the token has to be named for the
    // injector to find them.
    @Inject(TOKEN_OPTIONS) private readonly options: TokenOptions,
  ) {}

  /**
   * Creates an account and signs a credential for it.
   *
   * The name and the address are checked before anything is written, so a
   * rejected registration leaves no half-created user behind.
   */
  async register(raw: RegisterDto): Promise<AuthResult> {
    const input = parseRegister(raw);
    const usernameNormalized = normalizeName(input.username);
    const emailNormalized = normalizeName(input.email);

    await this.users.assertUsernameAvailable(usernameNormalized);
    await this.users.assertEmailAvailable(emailNormalized);

    const passwordHash = await hashPassword(input.password);

    let user;
    try {
      user = await this.users.create({
        username: input.username,
        usernameNormalized,
        email: input.email,
        emailNormalized,
        passwordHash,
      });
    } catch (error) {
      // Two registrations with the same name can reach the database at the
      // same time, and only one of them can win. The loser is told the same
      // thing the check above would have told it.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          "Field 'username' or 'email' is already taken",
        );
      }
      throw error;
    }

    return this.issue(user);
  }

  /**
   * Signs a credential for a registered user.
   *
   * An unknown address and a wrong password produce the same error, so the
   * response does not reveal whether the address is known.
   */
  async login(raw: LoginDto): Promise<AuthResult> {
    const input = parseLogin(raw);
    const emailNormalized = normalizeName(input.email);

    const user = await this.users.findByNormalizedEmail(emailNormalized);

    // The password is checked even when there is no user, so that the time
    // the request takes does not reveal whether the address exists.
    const hash = user?.passwordHash ?? DUMMY_HASH;
    const matches = await verifyPassword(input.password, hash);

    if (!user || !matches) {
      throw new UnauthorizedException('The email or the password is wrong');
    }

    return this.issue(user);
  }

  /**
   * Signs in with a Google ID token.
   *
   * The token is verified with Google (signature, expiry, audience) before
   * anything else; the account is then found, linked by verified email, or
   * created without a password.
   */
  async loginWithGoogle(idToken: string): Promise<AuthResult> {
    const identity = await this.google.verify(idToken);
    const user = await this.users.findOrCreateFromGoogle(identity);
    return this.issue(user);
  }

  /**
   * Revokes every credential of the user, on every device.
   *
   * The token generation is raised, so every token signed before — the one
   * that made this request included — is refused from now on.
   */
  async logout(userId: string): Promise<void> {
    await this.users.revokeTokens(userId);
  }

  /** Signs a credential for a user. */
  private async issue(user: {
    id: string;
    username: string;
    email: string;
    deckCount: number;
    tokenVersion: number;
    createdAt: Date;
  }): Promise<AuthResult> {
    const accessToken = await this.jwt.signAsync({
      sub: user.id,
      username: user.username,
      ver: user.tokenVersion,
    });

    return {
      accessToken,
      tokenType: 'Bearer',
      expiresIn: this.options.expiresInSeconds,
      user: {
        id: user.id,
        username: user.username,
        email: user.email,
        deckCount: user.deckCount,
        createdAt: user.createdAt,
      },
    };
  }
}

/**
 * A hash of a password nobody has.
 *
 * It exists so that a login for an unknown address spends the same time
 * checking a password as a login for a known one.
 */
const DUMMY_HASH = '$2b$12$C6UzMDM.H6dfI/f/IKcEe.7Zu0kFMDF3p5vHkW8jBqOGxKuBcyr4m';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === 'P2002'
  );
}
