import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { BookingsModule } from './bookings/bookings.module.js';
import { CatalogModule } from './catalog/catalog.module.js';
import { RateLimitGuard } from './common/guards/rate-limit.guard.js';
import { validateEnvironment } from './config/environment.js';
import { FlightsModule } from './flights/flights.module.js';
import { HealthModule } from './health/health.module.js';
import { HousingModule } from './housing/housing.module.js';
import { IdempotencyModule } from './idempotency/idempotency.module.js';
import { OutboxModule } from './outbox/outbox.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { QuotesModule } from './quotes/quotes.module.js';
import { RelocationModule } from './relocation/relocation.module.js';
import { WebhookReceiptModule } from './webhooks/webhook-receipt.module.js';
import { WebhooksHttpModule } from './webhooks/webhooks-http.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    PrismaModule,
    CatalogModule,
    AuthModule,
    AuditModule,
    IdempotencyModule,
    OutboxModule,
    WebhookReceiptModule,
    WebhooksHttpModule,
    HealthModule,
    FlightsModule,
    HousingModule,
    QuotesModule,
    BookingsModule,
    RelocationModule,
  ],
  providers: [{ provide: APP_GUARD, useClass: RateLimitGuard }],
})
export class AppModule {}
