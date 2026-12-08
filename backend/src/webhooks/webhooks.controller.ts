import {
  BadRequestException,
  Controller,
  Headers,
  HttpCode,
  Logger,
  Post,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuditService } from '../audit/audit.service.js';
import { assertBookingTransition, assertPaymentTransition } from '../bookings/booking-state-machine.js';
import { OutboxWorkerService } from '../bookings/outbox-worker.service.js';
import { assertJournalTransfer } from '../financial/journal-invariants.js';
import { StripePaymentAdapter } from '../integrations/payments/stripe-payment.adapter.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { WebhookReceiptService } from './webhook-receipt.service.js';

type RawBodyRequest = Request & { body: Buffer | Uint8Array };

@ApiTags('webhooks')
@Controller({ path: 'webhooks', version: '1' })
export class WebhooksController {
  private readonly logger = new Logger(WebhooksController.name);

  constructor(
    private readonly stripe: StripePaymentAdapter,
    private readonly prisma: PrismaService,
    private readonly receipts: WebhookReceiptService,
    private readonly audit: AuditService,
    private readonly outboxWorker: OutboxWorkerService,
  ) {}

  @Post('stripe')
  @HttpCode(200)
  @ApiOperation({
    summary: 'Verify and deduplicate Stripe payment webhook events.',
  })
  async handleStripe(
    @Req() req: RawBodyRequest,
    @Headers() headers: Record<string, string | undefined>,
  ) {
    const rawBody =
      req.body instanceof Uint8Array
        ? req.body
        : Buffer.from(JSON.stringify(req.body ?? {}), 'utf8');

    let verified;
    try {
      verified = await this.stripe.verifyWebhook(rawBody, headers);
    } catch (error) {
      throw new BadRequestException({
        code: 'WEBHOOK_VERIFICATION_FAILED',
        message: (error as Error).message,
      });
    }

    if (!this.prisma.isConfigured()) {
      return { received: true, persisted: false };
    }

    let triggerBookingId: string | undefined;
    const processed = await this.prisma.$transaction(async (tx) => {
      return this.receipts.processOnce(
        tx,
        {
          provider: 'stripe',
          providerEventId: verified.providerEventId,
          rawBody,
        },
        async (innerTx) => {
          const orFilter: Array<Record<string, unknown>> = [
            { providerPaymentId: verified.providerPaymentId },
          ];
          if (verified.sessionId) {
            orFilter.push({ providerCheckoutSessionId: verified.sessionId });
          }

          const attempt = await innerTx.paymentAttempt.findFirst({
            where: {
              provider: 'stripe',
              OR: orFilter,
            },
            include: { booking: true },
          });
          if (!attempt) {
            if (verified.sessionId && verified.paymentStatus === 'CAPTURED') {
              await innerTx.arrivalServiceOrder.updateMany({
                where: { stripeCheckoutSessionId: verified.sessionId },
                data: { paymentStatus: 'PAID', status: 'CONFIRMED' },
              });
            } else {
              this.logger.warn(
                `Webhook payment ${verified.providerPaymentId} not found locally.`,
              );
            }
            return;
          }

          if (attempt.status !== verified.paymentStatus) {
            assertPaymentTransition(attempt.status, verified.paymentStatus);
            await innerTx.paymentAttempt.update({
              where: { id: attempt.id },
              data: {
                ...(verified.providerPaymentId &&
                verified.providerPaymentId !== attempt.providerCheckoutSessionId
                  ? { providerPaymentId: verified.providerPaymentId }
                  : {}),
                status: verified.paymentStatus,
                ...(verified.paymentStatus === 'AUTHORIZED'
                  ? { authorizedAt: new Date() }
                  : {}),
                ...(verified.paymentStatus === 'CAPTURED'
                  ? { capturedAt: new Date() }
                  : {}),
              },
            });
          }

          const booking = attempt.booking;
          if (
            verified.paymentStatus === 'AUTHORIZED' &&
            booking.bookingStatus === 'AWAITING_PAYMENT'
          ) {
            assertBookingTransition(booking.bookingStatus, 'PAYMENT_AUTHORIZED');
            await innerTx.booking.update({
              where: { id: booking.id },
              data: {
                bookingStatus: 'PAYMENT_AUTHORIZED',
                paymentStatus: 'AUTHORIZED',
                version: { increment: 1 },
              },
            });
            await innerTx.outboxEvent.create({
              data: {
                eventType: 'BOOKING_SUBMIT_SUPPLIER',
                aggregateType: 'booking',
                aggregateId: booking.id,
                payload: { bookingId: booking.id },
              },
            });
            triggerBookingId = booking.id;
          } else if (verified.paymentStatus === 'CAPTURED') {
            assertJournalTransfer({
              debitAccountCode: 'psp.stripe.clearing',
              creditAccountCode: 'customer.escrow.payable',
              amountMinor: attempt.amountMinor,
              currency: attempt.currency,
            });
            await innerTx.journalEntry.createMany({
              data: {
                bookingId: booking.id,
                eventType: 'PAYMENT_CAPTURED',
                idempotencyKey: `stripe_cap_${verified.providerEventId}`,
                debitAccountCode: 'psp.stripe.clearing',
                creditAccountCode: 'customer.escrow.payable',
                amountMinor: attempt.amountMinor,
                currency: attempt.currency,
                externalReference: verified.providerPaymentId,
              },
              skipDuplicates: true,
            });
            await innerTx.booking.update({
              where: { id: booking.id },
              data: { paymentStatus: 'CAPTURED', version: { increment: 1 } },
            });
          } else if (verified.paymentStatus === 'FAILED') {
            await innerTx.booking.update({
              where: { id: booking.id },
              data: {
                paymentStatus: 'FAILED',
                bookingStatus: 'FAILED',
                version: { increment: 1 },
              },
            });
          }

          await this.audit.append(innerTx, {
            actorType: 'SYSTEM',
            action: `stripe.webhook.${verified.paymentStatus.toLowerCase()}`,
            targetType: 'booking',
            targetId: booking.publicReference,
            correlationId: verified.providerEventId,
          });
        },
      );
    });

    if (triggerBookingId) {
      await this.outboxWorker.processBatch(5);
    }

    return { received: true, deduplicated: !processed };
  }
}
