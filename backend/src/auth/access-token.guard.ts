import {
  CanActivate,
  ExecutionContext,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createRemoteJWKSet,
  errors,
  jwtVerify,
  type RemoteJWKSet,
} from 'jose';
import type { Request } from 'express';
import type { BackendEnvironment } from '../config/environment.js';
import type { Principal } from './principal.js';

type AuthenticatedRequest = Request & { principal?: Principal };

@Injectable()
export class AccessTokenGuard implements CanActivate {
  private readonly keySets = new Map<string, RemoteJWKSet>();

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const authorization = request.headers.authorization;
    const bearerMatch =
      typeof authorization === 'string'
        ? /^Bearer\s+(.+)$/i.exec(authorization)
        : undefined;
    const token = bearerMatch?.[1].trim() ?? '';

    if (!token || token.length > 16_384) {
      throw new UnauthorizedException('A bearer access token is required.');
    }

    const firebaseProjectId = this.config.get('FIREBASE_PROJECT_ID', {
      infer: true,
    });
    const issuer =
      this.config.get('AUTH_ISSUER', { infer: true }) ??
      (firebaseProjectId
        ? `https://securetoken.google.com/${firebaseProjectId}`
        : undefined);
    const audience =
      this.config.get('AUTH_AUDIENCE', { infer: true }) ?? firebaseProjectId;
    const jwksUrl =
      this.config.get('AUTH_JWKS_URL', { infer: true }) ??
      (firebaseProjectId
        ? 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'
        : undefined);

    if (!issuer || !audience || !jwksUrl) {
      throw new ServiceUnavailableException({
        code: 'IDENTITY_PROVIDER_NOT_CONFIGURED',
        message: 'Protected account and booking operations are not enabled.',
      });
    }

    try {
      const { payload } = await jwtVerify(token, this.keySet(jwksUrl), {
        issuer,
        audience,
        algorithms: ['RS256', 'ES256'],
      });
      if (!payload.sub || payload.sub.length > 255) {
        throw new UnauthorizedException('The access token has no subject.');
      }

      request.principal = {
        subject: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        name: typeof payload.name === 'string' ? payload.name : undefined,
      };
      return true;
    } catch (error) {
      if (error instanceof UnauthorizedException) throw error;
      if (error instanceof errors.JWKSTimeout) {
        throw new ServiceUnavailableException({
          code: 'IDENTITY_PROVIDER_TIMEOUT',
          message: 'Identity verification is temporarily unavailable.',
        });
      }
      if (error instanceof errors.JOSEError) {
        throw new UnauthorizedException(
          'The access token is invalid or expired.',
        );
      }
      throw new ServiceUnavailableException({
        code: 'IDENTITY_PROVIDER_UNAVAILABLE',
        message: 'Identity verification is temporarily unavailable.',
      });
    }
  }

  private keySet(jwksUrl: string): RemoteJWKSet {
    let cached = this.keySets.get(jwksUrl);
    if (!cached) {
      cached = createRemoteJWKSet(new URL(jwksUrl), {
        timeoutDuration: 5_000,
        cooldownDuration: 30_000,
        cacheMaxAge: 300_000,
      });
      this.keySets.set(jwksUrl, cached);
    }
    return cached;
  }
}
