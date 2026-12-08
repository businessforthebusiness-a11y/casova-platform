import { createHash } from 'node:crypto';
import { ConflictException, Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';

export interface VerifiedWebhookReceipt {
  provider: string;
  providerEventId: string;
  rawBody: Uint8Array;
}

@Injectable()
export class WebhookReceiptService {
  async processOnce(
    transaction: Prisma.TransactionClient,
    receipt: VerifiedWebhookReceipt,
    process: (transaction: Prisma.TransactionClient) => Promise<void>,
  ): Promise<boolean> {
    if (!/^[a-zA-Z0-9._:-]{1,80}$/.test(receipt.provider)) {
      throw new ConflictException({ code: 'INVALID_WEBHOOK_PROVIDER' });
    }
    if (!/^[A-Za-z0-9._:-]{1,255}$/.test(receipt.providerEventId)) {
      throw new ConflictException({ code: 'INVALID_WEBHOOK_EVENT_ID' });
    }

    const payloadHash = createHash('sha256')
      .update(receipt.rawBody)
      .digest('hex');
    const inserted = await transaction.webhookReceipt.createMany({
      data: {
        provider: receipt.provider,
        providerEventId: receipt.providerEventId,
        payloadHash,
      },
      skipDuplicates: true,
    });
    const saved = await transaction.webhookReceipt.findUnique({
      where: {
        provider_providerEventId: {
          provider: receipt.provider,
          providerEventId: receipt.providerEventId,
        },
      },
    });

    if (!saved || saved.payloadHash !== payloadHash) {
      throw new ConflictException({
        code: 'WEBHOOK_EVENT_ID_COLLISION',
        message:
          'The provider event identifier was reused with different content.',
      });
    }
    if (inserted.count === 0) {
      if (saved.processedAt) return false;
      throw new ConflictException({
        code: 'WEBHOOK_REQUIRES_RECONCILIATION',
        message: 'This event exists but has no completed processing record.',
      });
    }

    // Keep receipt, state changes, and outbox records in one transaction. Never call a provider here.
    await process(transaction);
    await transaction.webhookReceipt.update({
      where: { id: saved.id },
      data: { processedAt: new Date(), processingErrorCode: null },
    });
    return true;
  }
}
