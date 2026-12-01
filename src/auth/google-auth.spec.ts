import 'dotenv/config';
import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { JwtAuthGuard } from '../common/auth/jwt-auth.guard';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { UsersModule } from '../users/users.module';
import { UsersService } from '../users/users.service';
import {
  GoogleTokenVerifier,
  type GoogleIdentity,
} from '../common/auth/google-token.verifier';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';

/**
 * Google sign-in, with Google itself replaced: a "token" here is a key into a
 * table of identities, so the suite needs no network and no real account.
 */
describe('Google sign-in', () => {
  let auth: AuthService;
  let users: UsersService;
  let prisma: PrismaService;
  let jwt: JwtService;

  const run = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const tokens = new Map<string, GoogleIdentity>();
  const identity = (what: string, overrides: Partial<GoogleIdentity> = {}): string => {
    const token = `token-${run}-${what}`;
    tokens.set(token, {
      googleId: `gid-${run}-${what}`,
      email: `google-${run}-${what}@example.com`,
      emailVerified: true,
      name: `Google ${what} ${run}`,
      ...overrides,
    });
    return token;
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'test-secret-for-the-suite';
    process.env.AUTH_THROTTLE_LIMIT = '10000';

    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [PrismaModule, UsersModule, AuthModule],
    })
      .overrideProvider(GoogleTokenVerifier)
      .useValue({
        verify: async (token: string) => {
          const found = tokens.get(token);
          if (!found) throw new UnauthorizedException('The Google credential is not valid');
          return found;
        },
      })
      .compile();

    auth = moduleRef.get(AuthService);
    users = moduleRef.get(UsersService);
    prisma = moduleRef.get(PrismaService, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    await prisma.$connect();
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { emailNormalized: { startsWith: `google-${run}-` } },
    });
    await prisma.$disconnect();
  });

  it('creates an account without a password on first sign-in, and reuses it after', async () => {
    const token = identity('novo');

    const first = await auth.loginWithGoogle(token);
    expect(first.accessToken).toBeTruthy();

    const stored = await prisma.user.findUniqueOrThrow({ where: { id: first.user.id } });
    expect(stored.passwordHash).toBeNull();
    expect(stored.googleId).toBe(`gid-${run}-novo`);
    expect(stored.username.length).toBeGreaterThanOrEqual(3);

    const second = await auth.loginWithGoogle(token);
    expect(second.user.id).toBe(first.user.id);
  });

  it('takes over an unproven password account with the same email, locking the password holder out', async () => {
    // Somebody registers with an address that is not theirs...
    const email = `google-${run}-ligar@example.com`;
    const squatter = await auth.register({
      username: `google-${run}-ligar`,
      email,
      password: 'umaSenhaLonga',
    });

    // ...and the address's real owner later signs in with Google.
    const owner = await auth.loginWithGoogle(identity('ligar', { email }));
    expect(owner.user.id).toBe(squatter.user.id);

    // The password set without proof of the address no longer opens it...
    await expect(auth.login({ email, password: 'umaSenhaLonga' })).rejects.toThrow(
      UnauthorizedException,
    );
    // ...and the credential issued to whoever set it is revoked.
    const guard = new JwtAuthGuard(jwt, prisma);
    const contextFor = (token: string) =>
      ({
        switchToHttp: () => ({
          getRequest: () => ({ headers: { authorization: `Bearer ${token}` } }),
        }),
      }) as any;
    await expect(guard.canActivate(contextFor(squatter.accessToken))).rejects.toThrow(
      UnauthorizedException,
    );
    await expect(guard.canActivate(contextFor(owner.accessToken))).resolves.toBe(true);
  }, 30_000);

  it('refuses to link when Google has not verified the email', async () => {
    const email = `google-${run}-naoverificado@example.com`;
    await auth.register({ username: `google-${run}-nv`, email, password: 'umaSenhaLonga' });

    await expect(
      auth.loginWithGoogle(identity('naoverificado', { email, emailVerified: false })),
    ).rejects.toThrow(ForbiddenException);
    // The password account is untouched.
    await expect(auth.login({ email, password: 'umaSenhaLonga' })).resolves.toBeTruthy();
  }, 30_000);

  it('does not create an account for an email Google has not verified', async () => {
    await expect(
      auth.loginWithGoogle(identity('nv-novo', { emailVerified: false })),
    ).rejects.toThrow(ForbiddenException);
    expect(
      await prisma.user.findUnique({ where: { googleId: `gid-${run}-nv-novo` } }),
    ).toBeNull();
  });

  it('does not let an account linked to Google change its email', async () => {
    const { user } = await auth.loginWithGoogle(identity('trocar-email'));
    await expect(
      users.assertEmailChangeable(user.id, `google-${run}-outro@example.com`),
    ).rejects.toThrow(ForbiddenException);
    // Sending the same address back is not a change.
    await expect(
      users.assertEmailChangeable(user.id, `google-${run}-trocar-email@example.com`),
    ).resolves.toBeUndefined();
  });

  it('refuses an invalid Google token', async () => {
    await expect(auth.loginWithGoogle('not-a-real-token')).rejects.toThrow(UnauthorizedException);
  });

  it('gives a free username when the derived one is taken', async () => {
    const a = await auth.loginWithGoogle(identity('nome-a', { name: `Same Name ${run}` }));
    const b = await auth.loginWithGoogle(identity('nome-b', { name: `Same Name ${run}` }));
    expect(a.user.username).not.toBe(b.user.username);
  });

  it('a Google-only account is deleted by confirming with Google, not a password', async () => {
    const token = identity('apagar');
    const { user } = await auth.loginWithGoogle(token);

    await expect(users.deleteAccount(user.id, { password: 'qualquer' })).rejects.toThrow(
      ForbiddenException,
    );
    // Another person's Google token does not confirm it either.
    await expect(
      users.deleteAccount(user.id, { googleIdToken: identity('outra-pessoa') }),
    ).rejects.toThrow(ForbiddenException);

    await users.deleteAccount(user.id, { googleIdToken: token });
    expect(await prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
  });
});
