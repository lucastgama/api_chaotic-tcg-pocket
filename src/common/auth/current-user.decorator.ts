import { createParamDecorator, ExecutionContext } from '@nestjs/common';

/**
 * The identity of the caller.
 *
 * It is resolved from the credential alone. A request body never names a
 * user, so there is nothing for a caller to change (design D11).
 */
export interface AuthenticatedUser {
  id: string;
  username: string;
}

/**
 * Reads the calling user off the request.
 *
 * `@CurrentUser()` gives the whole identity; `@CurrentUser('id')` gives one
 * field of it.
 */
export const CurrentUser = createParamDecorator(
  (field: keyof AuthenticatedUser | undefined, context: ExecutionContext) => {
    const request = context.switchToHttp().getRequest();
    const user: AuthenticatedUser | undefined = request.user;
    if (!user) return undefined;
    return field ? user[field] : user;
  },
);
