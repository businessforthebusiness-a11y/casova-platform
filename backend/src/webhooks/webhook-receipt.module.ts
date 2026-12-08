import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { StripePaymentAdapter } from '../integrations/payments/stripe-payment.adapter.js';
import { WebhookReceiptService } from './webhook-receipt.service.js';
import { WebhooksController } from './webhooks.controller.js';

@Module({
  imports: [AuditModule],
  controllers: [WebhooksController],
  providers: [WebhookReceiptService, StripePaymentAdapter],
  exports: [WebhookReceiptService, StripePaymentAdapter],
})
export class WebhookReceiptModule {}
