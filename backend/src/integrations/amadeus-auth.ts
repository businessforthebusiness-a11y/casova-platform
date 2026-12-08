import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../config/environment.js';

@Injectable()
export class AmadeusAuthClient {
  private cachedToken: { token: string; expiresAtMs: number; baseUrl: string } | null =
    null;

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return Boolean(
      this.config.get('AMADEUS_CLIENT_ID', { infer: true }) &&
        this.config.get('AMADEUS_CLIENT_SECRET', { infer: true }),
    );
  }

  getBaseUrl(): string {
    const env = this.config.get('AMADEUS_ENV', { infer: true });
    return env === 'production'
      ? 'https://api.amadeus.com'
      : 'https://test.api.amadeus.com';
  }

  async getAccessToken(signal: AbortSignal): Promise<string> {
    const baseUrl = this.getBaseUrl();
    if (
      this.cachedToken &&
      this.cachedToken.baseUrl === baseUrl &&
      this.cachedToken.expiresAtMs > Date.now() + 30_000
    ) {
      return this.cachedToken.token;
    }

    const clientId = this.config.get('AMADEUS_CLIENT_ID', { infer: true });
    const clientSecret = this.config.get('AMADEUS_CLIENT_SECRET', {
      infer: true,
    });
    if (!clientId || !clientSecret) {
      throw new Error('AMADEUS_CREDENTIALS_NOT_CONFIGURED');
    }

    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: clientId,
      client_secret: clientSecret,
    });

    const response = await fetch(`${baseUrl}/v1/security/oauth2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal,
    });
    if (!response.ok) {
      throw new Error(`AMADEUS_AUTH_HTTP_${response.status}`);
    }

    const json = (await response.json()) as {
      access_token: string;
      expires_in?: number;
    };
    const ttlMs = Math.max(60, (json.expires_in ?? 1799) - 30) * 1000;
    this.cachedToken = {
      token: json.access_token,
      expiresAtMs: Date.now() + ttlMs,
      baseUrl,
    };
    return json.access_token;
  }
}
