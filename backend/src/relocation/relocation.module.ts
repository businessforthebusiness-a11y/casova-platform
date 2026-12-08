import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { WebhookReceiptModule } from '../webhooks/webhook-receipt.module.js';
import { RelocationController } from './relocation.controller.js';
import { RelocationService } from './relocation.service.js';

@Module({
  imports: [AuthModule, WebhookReceiptModule],
  controllers: [RelocationController],
  providers: [RelocationService],
})
export class RelocationModule {}
