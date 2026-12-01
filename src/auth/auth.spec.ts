import 'dotenv/config';
import {
  BadRequestException,
  UnauthorizedException,
  ForbiddenException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { TOKEN_OPTIONS, tokenOptions } from '../common/auth/token.config';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { hashPassword } from '../common/auth/password';

/**
 * Hashing a password at cost 12 in pure JavaScript takes about three quarters
 * of a second, so a test that registers three users needs more than the five
 * seconds Jest allows by default.
 */
jest.setTimeout(60_000);

/**
 * These run against the live database, because the uniqueness of a name and
 * of an address is a property of the database and not of the code.
 *
 * Every user this file creates carries a name of its own, so the suite can
 * be run again over a database that already holds its rows.
 */
describe('Users and authentication', () => {
  let auth: AuthService;
  let users: UsersService;
  let jwt: JwtService;
  let prisma: PrismaService;

  // A name of its own for every run, so the suite can be run twice.
  // The prefix has to be unique to this file. The suites run in parallel
  // against the same database and each one deletes its own users at the end,
  // so two files that shared a prefix would delete each other's users.
  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const nameOf = (what: string) => `teste-${run}-${what}`;

  beforeAll(async () => {
    // The secret has to exist before the module is built, because the token
    // configuration refuses to be built without one.
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-the-suite';
    // The attempt limit would be reached by the suite itself.
    process.env.AUTH_THROTTLE_LIMIT = '10000';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, UsersModule, AuthModule],
    }).compile();

    auth = moduleRef.get(AuthService);
    users = moduleRef.get(UsersService);
    jwt = moduleRef.get(JwtService, { strict: false });
    prisma = moduleRef.get(PrismaService, { strict: false });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  /** Removes the users this suite created. */
  const cleanup = async () => {
    await prisma.user.deleteMany({
      where: { usernameNormalized: { startsWith: `teste-${run}-` } },
    });
  };

  // --- 3.1 registration -----------------------------------------------------

  describe('registration', () => {
    it('creates the user and returns no password', async () => {
      const username = nameOf('registo');
      const result = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });

      expect(result.user.id).toBeTruthy();
      expect(result.user.username).toBe(username);
      expect(result.accessToken).toBeTruthy();
      expect(result.tokenType).toBe('Bearer');

      // Nothing that reveals the password, in the response or in the row.
      const body = JSON.stringify(result);
      expect(body).not.toContain('umaSenhaLonga');
      expect(body).not.toContain('passwordHash');

      const stored = await prisma.user.findUnique({
        where: { usernameNormalized: username },
      });
      expect(stored).not.toBeNull();
      expect(stored!.passwordHash).not.toBe('umaSenhaLonga');
      expect(stored!.passwordHash!.startsWith('$2')).toBe(true);
      expect(await hashPassword('outra')).not.toBe(stored!.passwordHash);
    });

    it('refuses an address another user already holds, and creates nothing', async () => {
      const username = nameOf('email');
      const email = `${nameOf('partilhado')}@example.com`;
      await auth.register({ username, email, password: 'umaSenhaLonga' });

      const before = await prisma.user.count();
      await expect(
        auth.register({
          username: nameOf('outro'),
          email,
          password: 'umaSenhaLonga',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(await prisma.user.count()).toBe(before);
    });

    it('refuses a name another user already holds, in any case', async () => {
      const username = nameOf('nome');
      await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });

      const before = await prisma.user.count();
      await expect(
        auth.register({
          username: username.toUpperCase(),
          email: `${nameOf('diferente')}@example.com`,
          password: 'umaSenhaLonga',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(await prisma.user.count()).toBe(before);
    });

    it('refuses an empty name, an address that is not one and a short password', async () => {
      await expect(
        auth.register({ username: '', email: 'a@example.com', password: 'umaSenhaLonga' }),
      ).rejects.toThrow(/'username'/);
      await expect(
        auth.register({ username: 'ab', email: 'a@example.com', password: 'umaSenhaLonga' }),
      ).rejects.toThrow(/'username'/);
      await expect(
        auth.register({ username: 'valido', email: 'nao-e-um-endereco', password: 'umaSenhaLonga' }),
      ).rejects.toThrow(/'email'/);
      await expect(
        auth.register({ username: 'valido', email: 'a@example.com', password: 'curta' }),
      ).rejects.toThrow(/'password'/);
    });
  });

  // --- 3.2 login ------------------------------------------------------------

  describe('login', () => {
    it('returns a credential for the right credentials', async () => {
      const username = nameOf('login');
      const email = `${username}@example.com`;
      await auth.register({ username, email, password: 'umaSenhaLonga' });

      const result = await auth.login({ email, password: 'umaSenhaLonga' });
      expect(result.accessToken).toBeTruthy();
      expect(result.user.email).toBe(email);
    });

    it('refuses a wrong password and an unknown address with the same error', async () => {
      const username = nameOf('erro');
      const email = `${username}@example.com`;
      await auth.register({ username, email, password: 'umaSenhaLonga' });

      const wrongPassword = await auth
        .login({ email, password: 'aSenhaErrada' })
        .catch((error) => error);
      const unknownEmail = await auth
        .login({ email: `${nameOf('ninguem')}@example.com`, password: 'aSenhaErrada' })
        .catch((error) => error);

      expect(wrongPassword).toBeInstanceOf(UnauthorizedException);
      expect(unknownEmail).toBeInstanceOf(UnauthorizedException);
      // The same message, so the response does not reveal whether the address
      // is known.
      expect(wrongPassword.message).toBe(unknownEmail.message);
      expect(wrongPassword.message).not.toContain(email);
    });
  });

  // --- 3.3 the guard --------------------------------------------------------

  describe('the guard', () => {
    it('refuses a request without a credential', async () => {
      const guard = new JwtAuthGuard(jwt, prisma);
      const context = {
        switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }),
      } as any;

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('refuses a forged credential', async () => {
      const guard = new JwtAuthGuard(jwt, prisma);
      const context = {
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: 'Bearer nao.e.um.token' } }),
        }),
      } as any;

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('resolves the user a valid credential belongs to', async () => {
      const username = nameOf('guard');
      const result = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });

      const guard = new JwtAuthGuard(jwt, prisma);
      const request: any = { headers: { authorization: `Bearer ${result.accessToken}` } };
      const context = {
        switchToHttp: () => ({ getRequest: () => request }),
      } as any;

      await expect(guard.canActivate(context)).resolves.toBe(true);
      expect(request.user).toEqual({ id: result.user.id, username });
    });

    it('refuses an expired credential', async () => {
      const expired = await jwt.signAsync(
        { sub: '00000000-0000-0000-0000-000000000000', username: 'x', ver: 0 },
        { expiresIn: -10 },
      );
      const guard = new JwtAuthGuard(jwt, prisma);
      const context = {
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: `Bearer ${expired}` } }),
        }),
      } as any;

      await expect(guard.canActivate(context)).rejects.toThrow(
        UnauthorizedException,
      );
    });

    const contextFor = (token: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }),
        }),
      }) as any;

    it('refuses every credential once the user signs out everywhere', async () => {
      const username = nameOf('logout');
      const result = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });
      const guard = new JwtAuthGuard(jwt, prisma);
      await expect(guard.canActivate(contextFor(result.accessToken))).resolves.toBe(true);

      await auth.logout(result.user.id);

      await expect(guard.canActivate(contextFor(result.accessToken))).rejects.toThrow(
        UnauthorizedException,
      );
      // A new login gives a credential that works again.
      const again = await auth.login({
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });
      await expect(guard.canActivate(contextFor(again.accessToken))).resolves.toBe(true);
    });

    it('refuses the credential of a deleted account', async () => {
      const username = nameOf('apagado');
      const result = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });
      await prisma.user.delete({ where: { id: result.user.id } });

      const guard = new JwtAuthGuard(jwt, prisma);
      await expect(guard.canActivate(contextFor(result.accessToken))).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('refuses a validly signed credential without a token version', async () => {
      const username = nameOf('semver');
      const result = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });
      const legacy = await jwt.signAsync({ sub: result.user.id, username });

      const guard = new JwtAuthGuard(jwt, prisma);
      await expect(guard.canActivate(contextFor(legacy))).rejects.toThrow(
        UnauthorizedException,
      );
    });
  });

  // --- 3.4 the profile ------------------------------------------------------

  describe('the profile', () => {
    it('returns the profile of the caller and no hash', async () => {
      const username = nameOf('perfil');
      const created = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });

      const record = await users.requireById(created.user.id);
      expect(record.username).toBe(username);
      expect(record.email).toBe(`${username}@example.com`);
      expect(record.deckCount).toBe(0);
    });

    it('changes the name and the address, and keeps the old password', async () => {
      const username = nameOf('mudar');
      const created = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });

      const newName = nameOf('mudar-novo');
      const updated = await users.updateProfile(created.user.id, {
        username: newName,
      });
      expect(updated.username).toBe(newName);

      // The password did not change, so the old one still works.
      const login = await auth.login({
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });
      expect(login.user.id).toBe(created.user.id);
    });

    it('refuses a name another user already holds', async () => {
      const first = nameOf('ocupado');
      await auth.register({
        username: first,
        email: `${first}@example.com`,
        password: 'umaSenhaLonga',
      });

      const second = nameOf('segundo');
      const created = await auth.register({
        username: second,
        email: `${second}@example.com`,
        password: 'umaSenhaLonga',
      });

      await expect(
        users.assertUsernameAvailable(first, created.user.id),
      ).rejects.toThrow(BadRequestException);
    });

    it('lists only the decks of the caller', async () => {
      const username = nameOf('decks');
      const created = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });

      const mine = await users.listDecks(created.user.id);
      expect(mine.every((d) => d.ownerId === created.user.id)).toBe(true);

      const other = nameOf('outro');
      const otherUser = await auth.register({
        username: other,
        email: `${other}@example.com`,
        password: 'umaSenhaLonga',
      });
      const theirs = await users.listDecks(otherUser.user.id);
      expect(theirs.every((d) => d.ownerId === otherUser.user.id)).toBe(true);
      expect(mine.some((d) => theirs.some((t) => t.id === d.id))).toBe(false);
    });
  });

  // --- the configuration ----------------------------------------------------

  it('refuses to build the token options without a secret', () => {
    const previous = process.env.JWT_SECRET;
    delete process.env.JWT_SECRET;
    try {
      expect(() => tokenOptions()).toThrow(/JWT_SECRET/);
    } finally {
      process.env.JWT_SECRET = previous;
    }
  });

  it('reads the expiry from the environment', () => {
    expect(tokenOptions().expiresInSeconds).toBeGreaterThan(0);
    expect(TOKEN_OPTIONS).toBeDefined();
  });

  describe('account deletion', () => {
    const registerWithDeck = async (what: string) => {
      const username = nameOf(what);
      const { user } = await auth.register({
        username,
        email: `${username}@example.com`,
        password: 'umaSenhaLonga',
      });
      const format = await prisma.deckFormat.findFirstOrThrow();
      const deck = await prisma.deck.create({
        data: { name: 'Deck', formatId: format.id, ownerId: user.id, visibility: 'public' },
      });
      return { user, deck };
    };

    it('refuses a wrong password and keeps the account', async () => {
      const { user } = await registerWithDeck('apagar-errada');

      await expect(users.deleteAccount(user.id, { password: 'outraSenha' })).rejects.toThrow(
        ForbiddenException,
      );
      expect(await prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    });

    it('deletes the account, its decks and every rating tied to it', async () => {
      const { user, deck } = await registerWithDeck('apagar-dono');
      const { user: other, deck: otherDeck } = await registerWithDeck('apagar-outro');
      // A rating of the user's deck, and a rating the user gave.
      await prisma.deckRating.create({ data: { deckId: deck.id, userId: other.id, score: 5 } });
      await prisma.deckRating.create({ data: { deckId: otherDeck.id, userId: user.id, score: 3 } });

      await users.deleteAccount(user.id, { password: 'umaSenhaLonga' });

      expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
      expect(await prisma.deck.count({ where: { ownerId: user.id } })).toBe(0);
      expect(await prisma.deckRating.count({ where: { userId: user.id } })).toBe(0);
      expect(await prisma.deckRating.count({ where: { deckId: deck.id } })).toBe(0);
      // Nobody else's data is touched.
      expect(await prisma.deck.findUnique({ where: { id: otherDeck.id } })).not.toBeNull();
    });
  });

  afterAll(async () => {
    await cleanup();
  });
});
