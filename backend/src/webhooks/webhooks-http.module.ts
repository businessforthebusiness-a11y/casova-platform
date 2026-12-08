import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { BookingsModule } from '../bookings/bookings.module.js';
import { WebhookReceiptModule } from './webhook-receipt.module.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({
  imports: [AuditModule, WebhookReceiptModule, BookingsModule],
  controllers: [WebhooksController],
})
export class WebhooksHttpModule {}
