import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { FlightsModule } from '../flights/flights.module.js';
import { HousingModule } from '../housing/housing.module.js';
import { IdempotencyModule } from '../idempotency/idempotency.module.js';
import { OutboxModule } from '../outbox/outbox.module.js';
import { WebhookReceiptModule } from '../webhooks/webhook-receipt.module.js';
import { BookingsController } from './bookings.controller.js';
import { BookingsService } from './bookings.service.js';
import { OutboxWorkerService } from './outbox-worker.service.js';

@Module({
  imports: [
    AuthModule,
    AuditModule,
    IdempotencyModule,
    OutboxModule,
    FlightsModule,
    HousingModule,
    WebhookReceiptModule,
  ],
  controllers: [BookingsController],
  providers: [BookingsService, OutboxWorkerService],
  exports: [BookingsService, OutboxWorkerService],
})
export class BookingsModule {}
