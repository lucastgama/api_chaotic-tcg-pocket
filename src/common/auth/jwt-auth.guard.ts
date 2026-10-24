import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { AuthenticatedUser } from './current-user.decorator';

/**
 * The shape the credential carries.
 *
 * Only the identifier and the name are in it: the credential is stateless, so
 * everything in it is readable by whoever holds it and cannot be revoked
 * (design D8).
 */
export interface TokenPayload {
  sub: string;
  username: string;
}

/** Reads the bearer token off the Authorization header. */
export function bearerToken(header: unknown): string | undefined {
  if (typeof header !== 'string') return undefined;
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : undefined;
}

/**
 * Verifies a credential and resolves the user it belongs to.
 *
 * A malformed, expired or foreign credential is refused the same way, so the
 * response does not say which of them it was.
 */
async function resolveUser(
  jwt: JwtService,
  context: ExecutionContext,
): Promise<AuthenticatedUser> {
  const request = context.switchToHttp().getRequest();
  const token = bearerToken(request.headers?.authorization);

  if (!token) {
    throw new UnauthorizedException('A credential is required');
  }

  let payload: TokenPayload;
  try {
    payload = await jwt.verifyAsync<TokenPayload>(token);
  } catch {
    throw new UnauthorizedException('The credential is not valid');
  }

  if (!payload?.sub) {
    throw new UnauthorizedException('The credential is not valid');
  }

  return { id: payload.sub, username: payload.username };
}

/**
 * Resolves the credential into the calling user.
 *
 * A request without a usable credential is refused. The user is never read
 * from the body or the query, so there is no way to act as somebody else
 * (design D11).
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    const user = await resolveUser(this.jwt, context);
    request.user = user;
    return true;
  }
}

/**
 * Resolves the credential when there is one, and lets the request through
 * when there is not.
 *
 * A route that is open to anybody but reports something about the caller — the
 * rating that caller gave, for instance — needs this: without a credential
 * there is no caller to report on, and that is not an error.
 *
 * A credential that is there and is not valid is still refused: silently
 * ignoring it would leave the caller believing it was accepted.
 */
@Injectable()
export class OptionalJwtAuthGuard implements CanActivate {
  constructor(private readonly jwt: JwtService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();
    if (!bearerToken(request.headers?.authorization)) {
      return true;
    }

    const user = await resolveUser(this.jwt, context);
    request.user = user;
    return true;
  }
}
