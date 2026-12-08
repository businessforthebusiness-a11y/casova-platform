import { createHash } from 'node:crypto';
import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { assertJournalTransfer } from '../financial/journal-invariants.js';
import {
  FLIGHT_SUPPLIERS,
  type FlightSupplierPort,
  type TravellerData,
} from '../integrations/flight-supplier.port.js';
import {
  LODGING_SUPPLIERS,
  type LodgingSupplierPort,
} from '../integrations/lodging-supplier.port.js';
import { StripePaymentAdapter } from '../integrations/payments/stripe-payment.adapter.js';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  assertBookingTransition,
  assertPaymentTransition,
  assertSupplierTransition,
} from './booking-state-machine.js';

@Injectable()
export class OutboxWorkerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OutboxWorkerService.name);
  private intervalHandle?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly stripe: StripePaymentAdapter,
    private readonly audit: AuditService,
    @Inject(FLIGHT_SUPPLIERS)
    private readonly flightSuppliers: readonly FlightSupplierPort[],
    @Inject(LODGING_SUPPLIERS)
    private readonly lodgingSuppliers: readonly LodgingSupplierPort[],
  ) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
      this.intervalHandle = setInterval(() => {
        void this.processBatch().catch((err) =>
          this.logger.warn(`Outbox tick failed: ${(err as Error).message}`),
        );
      }, 10_000);
      this.intervalHandle.unref();
    }
  }

  onModuleDestroy(): void {
    if (this.intervalHandle) clearInterval(this.intervalHandle);
  }

  async processBatch(limit = 10): Promise<number> {
    if (!this.prisma.isConfigured() || this.running) return 0;
    this.running = true;
    let processedCount = 0;

    try {
      const pending = await this.prisma.outboxEvent.findMany({
        where: {
          status: 'PENDING',
          availableAt: { lte: new Date() },
        },
        orderBy: { createdAt: 'asc' },
        take: limit,
      });

      for (const event of pending) {
        const claimed = await this.prisma.outboxEvent.updateMany({
          where: { id: event.id, status: 'PENDING' },
          data: { status: 'PROCESSING', lockedAt: new Date() },
        });
        if (claimed.count === 0) continue;

        try {
          if (event.eventType === 'BOOKING_SUBMIT_SUPPLIER') {
            await this.handleBookingSubmit(event.aggregateId);
          } else if (event.eventType === 'BOOKING_CANCEL') {
            await this.handleBookingCancel(event.aggregateId);
          }

          await this.prisma.outboxEvent.update({
            where: { id: event.id },
            data: {
              status: 'PUBLISHED',
              publishedAt: new Date(),
              lastErrorCode: null,
            },
          });
          processedCount++;
        } catch (error) {
          const attempts = event.attemptCount + 1;
          const deadLetter = attempts >= 5;
          await this.prisma.outboxEvent.update({
            where: { id: event.id },
            data: {
              status: deadLetter ? 'DEAD_LETTERED' : 'PENDING',
              attemptCount: attempts,
              availableAt: new Date(Date.now() + attempts * 15_000),
              lastErrorCode: (error as Error).message.slice(0, 80),
            },
          });
        }
      }
    } finally {
      this.running = false;
    }

    return processedCount;
  }

  async handleBookingSubmit(bookingId: string): Promise<void> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { user: true, quote: true, paymentAttempts: true, supplierAttempts: true },
    });
    if (!booking) return;

    // Step 1: Create Visa/Card Checkout Session if no payment attempt exists yet
    let paymentAttempt = booking.paymentAttempts[0];
    if (!paymentAttempt && this.stripe.isEnabled()) {
      const idemKey = `pay_${booking.id}`;
      const snapshot = booking.quote.resultSnapshot as Record<string, unknown>;
      const title =
        booking.productType === 'FLIGHT'
          ? `Casova Flight (${booking.publicReference})`
          : `Casova Stay: ${typeof snapshot?.propertyName === 'string' ? snapshot.propertyName : booking.publicReference}`;

      const session = await this.stripe.createCheckoutSession(
        {
          bookingReference: booking.publicReference,
          productTitle: title.slice(0, 120),
          amountMinor: booking.totalMinor,
          currency: booking.currency,
          idempotencyKey: idemKey,
          customerEmail: booking.user.email,
          manualCapture: true,
          kind: 'booking',
        },
        AbortSignal.timeout(10_000),
      );

      paymentAttempt = await this.prisma.paymentAttempt.create({
        data: {
          bookingId: booking.id,
          provider: 'stripe',
          providerPaymentId: session.paymentIntentId ?? null,
          providerCheckoutSessionId: session.sessionId,
          checkoutUrl: session.checkoutUrl,
          providerIdempotencyKey: idemKey,
          status: 'REQUIRES_ACTION',
          amountMinor: booking.totalMinor,
          currency: booking.currency,
        },
      });

      assertBookingTransition(booking.bookingStatus, 'AWAITING_PAYMENT');
      await this.prisma.booking.update({
        where: { id: booking.id },
        data: {
          bookingStatus: 'AWAITING_PAYMENT',
          paymentStatus: 'REQUIRES_ACTION',
          version: { increment: 1 },
        },
      });
      return;
    }

    const refreshed = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { quote: true, paymentAttempts: true },
    });
    if (!refreshed || refreshed.bookingStatus !== 'PAYMENT_AUTHORIZED') return;

    // Step 2: Reconcile existing supplier reference before submitting anew
    const immutableRef = refreshed.publicReference;
    const travellers = Array.isArray(refreshed.travellersSummary)
      ? (refreshed.travellersSummary as unknown as TravellerData[])
      : [{ givenName: 'Lead', familyName: 'Guest', dateOfBirth: '2000-01-01' }];

    let supplierResult: {
      supplierReference: string;
      status: 'PROCESSING' | 'CONFIRMED' | 'REJECTED' | 'UNKNOWN';
      ticketStatus?: 'PENDING' | 'ISSUED' | 'FAILED';
      documentIds: string[];
    };

    if (refreshed.productType === 'FLIGHT') {
      const supplier = this.flightSuppliers.find(
        (s) => s.id === refreshed.supplier && s.isEnabled(),
      );
      if (!supplier) throw new Error('FLIGHT_SUPPLIER_NOT_ENABLED');

      const existing = await supplier.getBookingByClientReference(
        immutableRef,
        AbortSignal.timeout(8_000),
      );
      supplierResult =
        existing ??
        (await supplier.createBooking(
          {
            supplierOfferId: refreshed.quote.supplierOfferId,
            immutableClientReference: immutableRef,
            travellers,
            totalAmountMinor: refreshed.totalMinor,
            currency: refreshed.currency,
          },
          AbortSignal.timeout(12_000),
        ));
    } else {
      const supplier = this.lodgingSuppliers.find(
        (s) => s.id === refreshed.supplier && s.isEnabled(),
      );
      if (!supplier) throw new Error('LODGING_SUPPLIER_NOT_ENABLED');

      const existing = await supplier.getBookingByClientReference(
        immutableRef,
        AbortSignal.timeout(8_000),
      );
      supplierResult =
        existing ??
        (await supplier.createBooking(
          {
            supplierOfferId: refreshed.quote.supplierOfferId,
            immutableClientReference: immutableRef,
            leadGuest: {
              givenName: travellers[0]?.givenName ?? 'Lead',
              familyName: travellers[0]?.familyName ?? 'Guest',
              email: travellers[0]?.email,
            },
            guestCount: Math.max(1, travellers.length),
          },
          AbortSignal.timeout(12_000),
        ));
    }

    const fingerprint = createHash('sha256')
      .update(`${refreshed.id}:${refreshed.quote.supplierOfferId}`)
      .digest('hex');

    await this.prisma.$transaction(async (tx) => {
      assertSupplierTransition(refreshed.supplierStatus, 'SUBMITTING');
      assertSupplierTransition('SUBMITTING', supplierResult.status);

      await tx.supplierAttempt.createMany({
        data: {
          bookingId: refreshed.id,
          supplier: refreshed.supplier,
          supplierReference: supplierResult.supplierReference,
          status: supplierResult.status,
          requestFingerprint: fingerprint,
          responseCode: supplierResult.status,
        },
        skipDuplicates: true,
      });

      const issuedDocIds =
        supplierResult.status === 'CONFIRMED' && supplierResult.documentIds.length === 0
          ? [`DOC-${supplierResult.supplierReference}`]
          : supplierResult.documentIds;

      for (const docId of issuedDocIds) {
        const key = `bookings/${refreshed.publicReference}/${docId}`;
        const checksum = createHash('sha256').update(key).digest('hex');
        const exists = await tx.bookingDocument.findFirst({
          where: { bookingId: refreshed.id, supplierDocumentId: docId },
        });
        if (!exists) {
          await tx.bookingDocument.create({
            data: {
              bookingId: refreshed.id,
              kind: refreshed.productType === 'FLIGHT' ? 'ETICKET' : 'VOUCHER',
              supplierDocumentId: docId,
              privateStorageKey: key,
              checksumSha256: checksum,
              issuedAt: new Date(),
            },
          });
        }
      }

      const nextStatus =
        supplierResult.status === 'CONFIRMED'
          ? 'CONFIRMED'
          : supplierResult.status === 'PROCESSING'
            ? 'SUPPLIER_PROCESSING'
            : supplierResult.status === 'REJECTED'
              ? 'FAILED'
              : 'MANUAL_REVIEW';

      await tx.booking.update({
        where: { id: refreshed.id },
        data: {
          bookingStatus: nextStatus,
          supplierStatus: supplierResult.status,
          supplierReference: supplierResult.supplierReference,
          ticketStatus:
            supplierResult.ticketStatus ??
            (supplierResult.status === 'CONFIRMED' ? 'ISSUED' : 'PENDING'),
          version: { increment: 1 },
        },
      });

      await this.audit.append(tx, {
        actorType: 'SYSTEM',
        action: `booking.supplier.${supplierResult.status.toLowerCase()}`,
        targetType: 'booking',
        targetId: refreshed.publicReference,
        correlationId: refreshed.id,
      });
    });

    // Step 3: Capture or void payment based on confirmed supplier state
    const attempt = refreshed.paymentAttempts[0];
    if (attempt?.providerPaymentId && this.stripe.isEnabled()) {
      if (supplierResult.status === 'CONFIRMED') {
        if (attempt.status === 'AUTHORIZED') {
          await this.stripe.capture(
            attempt.providerPaymentId,
            `cap_${refreshed.id}`,
            AbortSignal.timeout(8_000),
          );
        }
        await this.prisma.$transaction(async (tx) => {
          if (attempt.status !== 'CAPTURED') {
            assertPaymentTransition(attempt.status, 'CAPTURED');
            await tx.paymentAttempt.update({
              where: { id: attempt.id },
              data: { status: 'CAPTURED', capturedAt: new Date() },
            });
          }
          const feeMinor = refreshed.quote.platformFeeMinor;
          const supplierNetMinor =
            attempt.amountMinor > feeMinor ? attempt.amountMinor - feeMinor : attempt.amountMinor;

          assertJournalTransfer({
            debitAccountCode: 'psp.stripe.clearing',
            creditAccountCode: 'supplier.settlement.payable',
            amountMinor: supplierNetMinor,
            currency: attempt.currency,
          });
          await tx.journalEntry.createMany({
            data: {
              bookingId: refreshed.id,
              eventType: 'SUPPLIER_CONFIRMED_CAPTURE',
              idempotencyKey: `cap_${refreshed.id}`,
              debitAccountCode: 'psp.stripe.clearing',
              creditAccountCode: 'supplier.settlement.payable',
              amountMinor: supplierNetMinor,
              currency: attempt.currency,
              externalReference: attempt.providerPaymentId ?? undefined,
            },
            skipDuplicates: true,
          });

          if (feeMinor > 0n && attempt.amountMinor > feeMinor) {
            assertJournalTransfer({
              debitAccountCode: 'psp.stripe.clearing',
              creditAccountCode: 'platform.commission.revenue',
              amountMinor: feeMinor,
              currency: attempt.currency,
            });
            await tx.journalEntry.createMany({
              data: {
                bookingId: refreshed.id,
                eventType: 'PLATFORM_COMMISSION_EARNED',
                idempotencyKey: `fee_${refreshed.id}`,
                debitAccountCode: 'psp.stripe.clearing',
                creditAccountCode: 'platform.commission.revenue',
                amountMinor: feeMinor,
                currency: attempt.currency,
                externalReference: attempt.providerPaymentId ?? undefined,
              },
              skipDuplicates: true,
            });
          }

          await tx.booking.update({
            where: { id: refreshed.id },
            data: { paymentStatus: 'CAPTURED', version: { increment: 1 } },
          });
        });
      } else if (supplierResult.status === 'REJECTED') {
        await this.stripe.void(
          attempt.providerPaymentId,
          `void_${refreshed.id}`,
          AbortSignal.timeout(8_000),
        );
        await this.prisma.paymentAttempt.update({
          where: { id: attempt.id },
          data: { status: 'VOIDED' },
        });
        await this.prisma.booking.update({
          where: { id: refreshed.id },
          data: { paymentStatus: 'VOIDED', version: { increment: 1 } },
        });
      }
    }
  }

  async handleBookingCancel(bookingId: string): Promise<void> {
    const booking = await this.prisma.booking.findUnique({
      where: { id: bookingId },
      include: { paymentAttempts: true },
    });
    if (!booking) return;

    if (booking.supplierReference) {
      if (booking.productType === 'FLIGHT') {
        const supplier = this.flightSuppliers.find(
          (s) => s.id === booking.supplier && s.isEnabled(),
        );
        if (supplier) {
          await supplier.cancelBooking(
            booking.supplierReference,
            booking.publicReference,
            AbortSignal.timeout(10_000),
          );
        }
      } else {
        const supplier = this.lodgingSuppliers.find(
          (s) => s.id === booking.supplier && s.isEnabled(),
        );
        if (supplier) {
          await supplier.cancelBooking(
            booking.supplierReference,
            booking.publicReference,
            AbortSignal.timeout(10_000),
          );
        }
      }
    }

    const attempt = booking.paymentAttempts[0];
    if (attempt?.providerPaymentId && this.stripe.isEnabled()) {
      if (attempt.status === 'CAPTURED') {
        await this.stripe.refund(
          attempt.providerPaymentId,
          attempt.amountMinor,
          `ref_${booking.id}`,
          AbortSignal.timeout(10_000),
        );
      } else if (attempt.status === 'AUTHORIZED') {
        await this.stripe.void(
          attempt.providerPaymentId,
          `void_cancel_${booking.id}`,
          AbortSignal.timeout(10_000),
        );
      }
    }

    await this.prisma.booking.update({
      where: { id: booking.id },
      data: {
        bookingStatus: 'CANCELLED',
        supplierStatus: 'CANCELLED',
        version: { increment: 1 },
      },
    });
  }
}
