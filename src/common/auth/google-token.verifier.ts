import { Injectable, ServiceUnavailableException, UnauthorizedException } from '@nestjs/common';
import { OAuth2Client } from 'google-auth-library';

/** What the app may trust about a Google account once its ID token checks out. */
export interface GoogleIdentity {
  /** Google's stable account id (`sub`). */
  googleId: string;
  email: string;
  emailVerified: boolean;
  name: string | null;
}

/**
 * Verifies Google ID tokens: signature, expiry, issuer and audience.
 *
 * The audience is the **Web** OAuth client id (the `webClientId` the app
 * passes to Google Sign-In). Several ids may be listed, comma-separated, in
 * `GOOGLE_CLIENT_IDS`. A provider of its own so tests can replace it.
 */
@Injectable()
export class GoogleTokenVerifier {
  private readonly client = new OAuth2Client();

  private audiences(): string[] {
    return (process.env.GOOGLE_CLIENT_IDS ?? '')
      .split(',')
      .map((id) => id.trim())
      .filter(Boolean);
  }

  async verify(idToken: string): Promise<GoogleIdentity> {
    const audience = this.audiences();
    if (audience.length === 0) {
      throw new ServiceUnavailableException('Google sign-in is not configured on this server');
    }

    let payload;
    try {
      const ticket = await this.client.verifyIdToken({ idToken, audience });
      payload = ticket.getPayload();
    } catch {
      throw new UnauthorizedException('The Google credential is not valid');
    }
    if (!payload?.sub || !payload.email) {
      throw new UnauthorizedException('The Google credential is not valid');
    }

    return {
      googleId: payload.sub,
      email: payload.email,
      emailVerified: payload.email_verified === true,
      name: payload.name ?? null,
    };
  }
}
