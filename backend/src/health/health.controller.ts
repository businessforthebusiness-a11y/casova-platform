import { Controller, Get } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { SkipThrottle } from '../common/guards/rate-limit.guard.js';
import type { BackendEnvironment } from '../config/environment.js';
import { PrismaService } from '../prisma/prisma.service.js';

@SkipThrottle()
@Controller({ path: 'health', version: '1' })
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaHealth: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  @Get('live')
  @HealthCheck()
  live() {
    return {
      status: 'ok',
      service: 'casova-api',
      timestamp: new Date().toISOString(),
      providers: {
        openData: this.config.get('ENABLE_OPEN_DATA_SOURCES', { infer: true }),
        duffel: Boolean(this.config.get('DUFFEL_API_TOKEN', { infer: true })),
        kiwi: Boolean(this.config.get('KIWI_TEQUILA_API_KEY', { infer: true })),
        travelpayouts: Boolean(
          this.config.get('TRAVELPAYOUTS_TOKEN', { infer: true }),
        ),
        serpapi: Boolean(this.config.get('SERPAPI_API_KEY', { infer: true })),
        liteApi: Boolean(this.config.get('LITEAPI_API_KEY', { infer: true })),
        amadeus: Boolean(
          this.config.get('AMADEUS_CLIENT_ID', { infer: true }) &&
            this.config.get('AMADEUS_CLIENT_SECRET', { infer: true }),
        ),
        stripe: Boolean(this.config.get('STRIPE_SECRET_KEY', { infer: true })),
        databaseConfigured: this.prisma.isConfigured(),
        firebaseAuthConfigured: Boolean(
          this.config.get('FIREBASE_PROJECT_ID', { infer: true }) ||
            this.config.get('AUTH_ISSUER', { infer: true }),
        ),
      },
    };
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([
      () =>
        this.prismaHealth.pingCheck('database', this.prisma).withTimeout(1_500),
    ]);
  }
}
