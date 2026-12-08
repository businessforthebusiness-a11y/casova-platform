import { randomBytes } from 'node:crypto';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import type { Principal } from '../auth/principal.js';
import { Prisma } from '../generated/prisma/client.js';
import { IdempotencyService } from '../idempotency/idempotency.service.js';
import {
  FLIGHT_SUPPLIERS,
  type FlightSupplierPort,
} from '../integrations/flight-supplier.port.js';
import {
  LODGING_SUPPLIERS,
  type LodgingSupplierPort,
} from '../integrations/lodging-supplier.port.js';
import { StripePaymentAdapter } from '../integrations/payments/stripe-payment.adapter.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { assertBookingTransition } from './booking-state-machine.js';
import type { CreateBookingDto } from './create-booking.dto.js';
import { buildBookingInvoicePayload, renderBookingInvoiceHtml } from './invoice-renderer.js';
import { OutboxWorkerService } from './outbox-worker.service.js';

@Injectable()
export class BookingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly idempotency: IdempotencyService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    private readonly outboxWorker: OutboxWorkerService,
    private readonly stripe: StripePaymentAdapter,
    @Inject(FLIGHT_SUPPLIERS)
    private readonly flightSuppliers: readonly FlightSupplierPort[],
    @Inject(LODGING_SUPPLIERS)
    private readonly lodgingSuppliers: readonly LodgingSupplierPort[],
  ) {}

  async create(
    principal: Principal,
    command: CreateBookingDto,
    idempotencyKey: string | undefined,
  ) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database persistence is required for direct bookings.',
      });
    }
    if (!command.termsAccepted) {
      throw new BadRequestException({
        code: 'TERMS_ACCEPTANCE_REQUIRED',
        message: 'The final quote and booking terms must be accepted.',
      });
    }
    if (!idempotencyKey || !/^[A-Za-z0-9._:-]{16,128}$/.test(idempotencyKey)) {
      throw new BadRequestException({
        code: 'IDEMPOTENCY_KEY_REQUIRED',
        message:
          'Send a new random Idempotency-Key for each booking attempt and reuse it for retries.',
      });
    }

    const user = await this.auth.ensureUser(principal);
    const quote = await this.prisma.quote.findFirst({
      where: { id: command.quoteId, userId: user.id },
    });
    if (!quote) {
      throw new NotFoundException({
        code: 'QUOTE_NOT_FOUND',
        message: 'The quote is unavailable or does not belong to this account.',
      });
    }
    if (quote.status !== 'ACTIVE' || quote.expiresAt <= new Date()) {
      throw new BadRequestException({
        code: 'QUOTE_EXPIRED',
        message: 'The quote must be refreshed before booking.',
      });
    }

    const supplierActive =
      quote.productType === 'FLIGHT'
        ? this.flightSuppliers.some(
            (s) => s.id === quote.supplier && s.isEnabled(),
          )
        : this.lodgingSuppliers.some(
            (s) => s.id === quote.supplier && s.isEnabled(),
          );

    if (!supplierActive || !this.stripe.isEnabled()) {
      throw new ServiceUnavailableException({
        code: 'BOOKING_ADAPTERS_NOT_CONFIGURED',
        message:
          'Direct in-app checkout requires both the live supplier key and STRIPE_SECRET_KEY to be configured.',
      });
    }

    const result = await this.idempotency.execute({
      identitySubject: principal.subject,
      idempotencyKey,
      operation: 'bookings.create',
      request: {
        quoteId: command.quoteId,
        termsAccepted: command.termsAccepted,
        travellers: command.travellers ?? [],
      },
      userId: user.id,
      execute: async (tx) => {
        const publicReference = `CSV-${randomBytes(5).toString('hex').toUpperCase()}`;
        await tx.quote.update({
          where: { id: quote.id },
          data: { status: 'CONSUMED' },
        });
        const created = await tx.booking.create({
          data: {
            publicReference,
            userId: user.id,
            quoteId: quote.id,
            productType: quote.productType,
            bookingStatus: 'CREATED',
            paymentStatus: 'CREATED',
            supplierStatus: 'NOT_SUBMITTED',
            ticketStatus:
              quote.productType === 'FLIGHT' ? 'PENDING' : 'NOT_REQUIRED',
            currency: quote.currency,
            totalMinor: quote.totalMinor,
            supplier: quote.supplier,
            travellersSummary: (command.travellers ?? []) as unknown as Prisma.InputJsonValue,
          },
        });

        await this.outbox.enqueue(tx, {
          eventType: 'BOOKING_SUBMIT_SUPPLIER',
          aggregateType: 'booking',
          aggregateId: created.id,
          payload: { bookingId: created.id },
        });

        await this.audit.append(tx, {
          actorType: 'USER',
          userId: user.id,
          action: 'booking.created',
          targetType: 'booking',
          targetId: publicReference,
          correlationId: idempotencyKey,
        });

        return {
          statusCode: 201,
          body: {
            publicReference,
            bookingStatus: created.bookingStatus,
            paymentStatus: created.paymentStatus,
            supplierStatus: created.supplierStatus,
            ticketStatus: created.ticketStatus,
            currency: created.currency,
            totalMinor: created.totalMinor.toString(),
          },
        };
      },
    });

    if (!result.replayed) {
      await this.outboxWorker.processBatch(5);
    }

    const latest = await this.getByReference(
      principal,
      String(result.body.publicReference),
    );
    return { ...latest, replayed: result.replayed };
  }

  async listForUser(principal: Principal) {
    if (!this.prisma.isConfigured()) {
      return { bookings: [] };
    }
    const user = await this.auth.ensureUser(principal);
    const items = await this.prisma.booking.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      include: {
        documents: true,
        paymentAttempts: { orderBy: { createdAt: 'desc' }, take: 1 },
        quote: { select: { resultSnapshot: true } },
      },
    });
    return {
      bookings: items.map((b) => {
        const latestPay = b.paymentAttempts[0];
        return {
          publicReference: b.publicReference,
          productType: b.productType,
          supplier: b.supplier,
          supplierReference: b.supplierReference,
          bookingStatus: b.bookingStatus,
          paymentStatus: b.paymentStatus,
          supplierStatus: b.supplierStatus,
          ticketStatus: b.ticketStatus,
          currency: b.currency,
          totalMinor: b.totalMinor.toString(),
          checkoutUrl:
            b.bookingStatus === 'AWAITING_PAYMENT'
              ? latestPay?.checkoutUrl ?? null
              : null,
          summary: b.quote.resultSnapshot,
          documents: b.documents.map((d) => ({
            kind: d.kind,
            supplierDocumentId: d.supplierDocumentId,
            issuedAt: d.issuedAt.toISOString(),
          })),
          createdAt: b.createdAt.toISOString(),
          updatedAt: b.updatedAt.toISOString(),
        };
      }),
    };
  }

  async getByReference(principal: Principal, publicReference: string) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'DATABASE_NOT_CONFIGURED' });
    }
    if (!/^[A-Z0-9-]{8,32}$/.test(publicReference)) {
      throw new NotFoundException({
        code: 'BOOKING_NOT_FOUND',
        message: 'Booking not found.',
      });
    }
    const booking = await this.prisma.booking.findFirst({
      where: {
        publicReference,
        user: { identitySub: principal.subject },
      },
      include: {
        documents: true,
        paymentAttempts: { orderBy: { createdAt: 'desc' }, take: 1 },
        quote: { select: { resultSnapshot: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException({
        code: 'BOOKING_NOT_FOUND',
        message: 'Booking not found.',
      });
    }

    const latestPay = booking.paymentAttempts[0];
    return {
      publicReference: booking.publicReference,
      productType: booking.productType,
      supplier: booking.supplier,
      supplierReference: booking.supplierReference,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
      supplierStatus: booking.supplierStatus,
      ticketStatus: booking.ticketStatus,
      currency: booking.currency,
      totalMinor: booking.totalMinor.toString(),
      checkoutUrl:
        booking.bookingStatus === 'AWAITING_PAYMENT'
          ? latestPay?.checkoutUrl ?? null
          : null,
      summary: booking.quote.resultSnapshot,
      documents: booking.documents.map((d) => ({
        kind: d.kind,
        supplierDocumentId: d.supplierDocumentId,
        issuedAt: d.issuedAt.toISOString(),
      })),
      createdAt: booking.createdAt.toISOString(),
      updatedAt: booking.updatedAt.toISOString(),
    };
  }

  async syncPayment(principal: Principal, publicReference: string) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'DATABASE_NOT_CONFIGURED' });
    }
    const booking = await this.prisma.booking.findFirst({
      where: { publicReference, user: { identitySub: principal.subject } },
      include: { paymentAttempts: { orderBy: { createdAt: 'desc' }, take: 1 } },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND' });
    }

    const attempt = booking.paymentAttempts[0];
    if (
      attempt?.providerCheckoutSessionId &&
      this.stripe.isEnabled() &&
      booking.bookingStatus === 'AWAITING_PAYMENT'
    ) {
      const verified = await this.stripe.retrieveCheckoutSession(
        attempt.providerCheckoutSessionId,
        AbortSignal.timeout(10_000),
      );
      if (
        verified.paymentStatus === 'AUTHORIZED' ||
        verified.paymentStatus === 'CAPTURED'
      ) {
        await this.prisma.$transaction(async (tx) => {
          await tx.paymentAttempt.update({
            where: { id: attempt.id },
            data: {
              ...(verified.paymentIntentId
                ? { providerPaymentId: verified.paymentIntentId }
                : {}),
              status: verified.paymentStatus,
              ...(verified.paymentStatus === 'AUTHORIZED'
                ? { authorizedAt: new Date() }
                : { capturedAt: new Date() }),
            },
          });
          assertBookingTransition(booking.bookingStatus, 'PAYMENT_AUTHORIZED');
          await tx.booking.update({
            where: { id: booking.id },
            data: {
              bookingStatus: 'PAYMENT_AUTHORIZED',
              paymentStatus: verified.paymentStatus,
              version: { increment: 1 },
            },
          });
        });
        await this.outboxWorker.handleBookingSubmit(booking.id);
      } else if (verified.paymentStatus === 'VOIDED') {
        await this.prisma.booking.update({
          where: { id: booking.id },
          data: {
            bookingStatus: 'FAILED',
            paymentStatus: 'VOIDED',
            version: { increment: 1 },
          },
        });
      }
    } else if (booking.bookingStatus === 'PAYMENT_AUTHORIZED') {
      await this.outboxWorker.handleBookingSubmit(booking.id);
    }

    return this.getByReference(principal, publicReference);
  }

  async getTicket(principal: Principal, publicReference: string) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'DATABASE_NOT_CONFIGURED' });
    }
    const booking = await this.prisma.booking.findFirst({
      where: {
        publicReference,
        user: { identitySub: principal.subject },
      },
      include: {
        documents: { orderBy: { issuedAt: 'asc' } },
        quote: { select: { resultSnapshot: true, termsSnapshot: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND' });
    }
    return {
      publicReference: booking.publicReference,
      pnr: booking.supplierReference,
      productType: booking.productType,
      supplier: booking.supplier,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
      ticketStatus: booking.ticketStatus,
      currency: booking.currency,
      totalMinor: booking.totalMinor.toString(),
      travellers: booking.travellersSummary ?? [],
      itinerary: booking.quote.resultSnapshot,
      terms: booking.quote.termsSnapshot,
      documents: booking.documents.map((d) => ({
        kind: d.kind,
        documentNumber: d.supplierDocumentId,
        checksumSha256: d.checksumSha256,
        issuedAt: d.issuedAt.toISOString(),
      })),
      issuedAt: booking.updatedAt.toISOString(),
    };
  }

  async getInvoice(principal: Principal, publicReference: string, format?: string) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'DATABASE_NOT_CONFIGURED' });
    }
    const booking = await this.prisma.booking.findFirst({
      where: {
        publicReference,
        user: { identitySub: principal.subject },
      },
      include: {
        user: { select: { email: true, displayName: true } },
        paymentAttempts: { orderBy: { createdAt: 'desc' }, take: 1 },
        quote: { select: { resultSnapshot: true } },
      },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND' });
    }
    const payload = buildBookingInvoicePayload({
      publicReference: booking.publicReference,
      productType: booking.productType,
      supplier: booking.supplier,
      supplierReference: booking.supplierReference,
      bookingStatus: booking.bookingStatus,
      paymentStatus: booking.paymentStatus,
      currency: booking.currency,
      totalMinor: booking.totalMinor,
      createdAt: booking.createdAt,
      updatedAt: booking.updatedAt,
      customerEmail: booking.user.email,
      customerName: booking.user.displayName,
      travellers: booking.travellersSummary,
      itinerary: (booking.quote.resultSnapshot as Record<string, unknown>) ?? {},
      paymentAttempt: booking.paymentAttempts[0] ?? null,
    });
    if (format === 'html') {
      return { html: renderBookingInvoiceHtml(payload) };
    }
    return payload;
  }

  async cancel(principal: Principal, publicReference: string) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'DATABASE_NOT_CONFIGURED' });
    }
    const booking = await this.prisma.booking.findFirst({
      where: { publicReference, user: { identitySub: principal.subject } },
    });
    if (!booking) {
      throw new NotFoundException({ code: 'BOOKING_NOT_FOUND' });
    }
    if (booking.bookingStatus === 'CANCELLED') {
      return this.getByReference(principal, publicReference);
    }

    assertBookingTransition(booking.bookingStatus, 'CANCEL_PENDING');
    await this.prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id: booking.id },
        data: { bookingStatus: 'CANCEL_PENDING', version: { increment: 1 } },
      });
      await this.outbox.enqueue(tx, {
        eventType: 'BOOKING_CANCEL',
        aggregateType: 'booking',
        aggregateId: booking.id,
        payload: { bookingId: booking.id },
      });
      await this.audit.append(tx, {
        actorType: 'USER',
        userId: booking.userId,
        action: 'booking.cancel_requested',
        targetType: 'booking',
        targetId: publicReference,
        correlationId: booking.id,
      });
    });

    await this.outboxWorker.processBatch(5);
    return this.getByReference(principal, publicReference);
  }
}
