import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthService } from '../auth/auth.service.js';
import type { Principal } from '../auth/principal.js';
import type { BackendEnvironment } from '../config/environment.js';
import { Prisma } from '../generated/prisma/client.js';
import {
  FLIGHT_SUPPLIERS,
  type FlightSupplierPort,
} from '../integrations/flight-supplier.port.js';
import {
  LODGING_SUPPLIERS,
  type LodgingSupplierPort,
} from '../integrations/lodging-supplier.port.js';
import { calculateAllInTotalMinor } from '../pricing/price-calculator.js';
import { assertQuoteMoney } from '../pricing/quote-invariants.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreateQuoteDto } from './create-quote.dto.js';

@Injectable()
export class QuotesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly config: ConfigService<BackendEnvironment, true>,
    @Inject(FLIGHT_SUPPLIERS)
    private readonly flightSuppliers: readonly FlightSupplierPort[],
    @Inject(LODGING_SUPPLIERS)
    private readonly lodgingSuppliers: readonly LodgingSupplierPort[],
  ) {}

  async create(principal: Principal, dto: CreateQuoteDto) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_NOT_CONFIGURED',
        message: 'Database persistence is required to lock a quote.',
      });
    }

    const user = await this.auth.ensureUser(principal);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);

    try {
      let supplierBaseMinor: bigint;
      let mandatoryFeesMinor: bigint;
      let currency: string;
      let expiresAt: Date;
      let priceCheckedAt: Date;
      let termsSnapshot: Record<string, unknown>;
      let resultSnapshot: Record<string, unknown>;
      let resolvedOfferId = dto.supplierOfferId;

      if (dto.productType === 'FLIGHT') {
        const supplier = this.flightSuppliers.find(
          (s) => s.id === dto.supplier && s.isEnabled(),
        );
        if (!supplier) {
          throw new ServiceUnavailableException({
            code: 'SUPPLIER_NOT_AVAILABLE',
            message: `Flight supplier "${dto.supplier}" is not enabled on this server.`,
          });
        }
        const liveOffer = await supplier.reprice(
          dto.supplierOfferId,
          controller.signal,
        );
        supplierBaseMinor = liveOffer.price.amountMinor;
        mandatoryFeesMinor = liveOffer.mandatoryFees.amountMinor;
        currency = liveOffer.price.currency;
        expiresAt = new Date(liveOffer.expiresAt);
        priceCheckedAt = new Date(liveOffer.checkedAt);
        resolvedOfferId = liveOffer.supplierOfferId;
        termsSnapshot = liveOffer.termsSnapshot;
        resultSnapshot = {
          segments: liveOffer.segments,
          baggageSummary: liveOffer.baggageSummary,
          cabinClass: liveOffer.cabinClass ?? null,
          display: liveOffer.displaySnapshot,
        };
      } else {
        const supplier = this.lodgingSuppliers.find(
          (s) => s.id === dto.supplier && s.isEnabled(),
        );
        if (!supplier) {
          throw new ServiceUnavailableException({
            code: 'SUPPLIER_NOT_AVAILABLE',
            message: `Accommodation supplier "${dto.supplier}" is not enabled on this server.`,
          });
        }
        const liveOffer = await supplier.reprice(
          dto.supplierOfferId,
          controller.signal,
        );
        supplierBaseMinor = liveOffer.supplierBaseMinor;
        mandatoryFeesMinor = liveOffer.mandatoryFeesMinor;
        currency = liveOffer.currency;
        expiresAt = new Date(liveOffer.expiresAt);
        priceCheckedAt = new Date(liveOffer.checkedAt);
        resolvedOfferId = liveOffer.supplierOfferId;
        termsSnapshot = liveOffer.cancellationTerms;
        resultSnapshot = {
          propertyName: liveOffer.propertyName,
          area: liveOffer.area ?? null,
          roomDescription: liveOffer.roomDescription ?? null,
          display: liveOffer.displaySnapshot,
        };
      }

      const selectedExtrasMinor = BigInt(dto.selectedExtrasMinor ?? 0);
      const maxFee = this.config.get('PLATFORM_MAX_FEE_MINOR', { infer: true });
      const { platformFeeMinor, totalMinor } = calculateAllInTotalMinor(
        supplierBaseMinor,
        mandatoryFeesMinor,
        selectedExtrasMinor,
        {
          feeBps: BigInt(this.config.get('PLATFORM_FEE_BPS', { infer: true })),
          minFeeMinor: BigInt(
            this.config.get('PLATFORM_MIN_FEE_MINOR', { infer: true }),
          ),
          maxFeeMinor: maxFee !== undefined ? BigInt(maxFee) : undefined,
        },
      );

      assertQuoteMoney({
        supplierBaseMinor,
        mandatoryFeesMinor,
        selectedExtrasMinor,
        platformFeeMinor,
        totalMinor,
        currency,
      });

      const minWindowEnd = new Date(priceCheckedAt.getTime() + 60_000);
      if (expiresAt <= minWindowEnd) {
        expiresAt = new Date(priceCheckedAt.getTime() + 15 * 60_000);
      }

      const quote = await this.prisma.quote.create({
        data: {
          userId: user.id,
          productType: dto.productType,
          supplier: dto.supplier,
          supplierOfferId: resolvedOfferId,
          currency,
          supplierBaseMinor,
          mandatoryFeesMinor,
          selectedExtrasMinor,
          platformFeeMinor,
          totalMinor,
          status: 'ACTIVE',
          priceCheckedAt,
          expiresAt,
          termsSnapshot: termsSnapshot as Prisma.InputJsonObject,
          resultSnapshot: resultSnapshot as Prisma.InputJsonObject,
        },
      });

      const priceChanged =
        dto.expectedTotalMinor !== undefined &&
        BigInt(dto.expectedTotalMinor) !== totalMinor;

      return {
        quoteId: quote.id,
        status: quote.status,
        productType: quote.productType,
        supplier: quote.supplier,
        supplierOfferId: quote.supplierOfferId,
        currency: quote.currency,
        baseAmountMinor: (quote.supplierBaseMinor + quote.platformFeeMinor).toString(),
        mandatoryFeesMinor: quote.mandatoryFeesMinor.toString(),
        selectedExtrasMinor: quote.selectedExtrasMinor.toString(),
        totalMinor: quote.totalMinor.toString(),
        priceChanged,
        priceCheckedAt: quote.priceCheckedAt.toISOString(),
        expiresAt: quote.expiresAt.toISOString(),
        terms: quote.termsSnapshot,
        summary: quote.resultSnapshot,
      };
    } catch (error) {
      if (
        error instanceof ServiceUnavailableException ||
        error instanceof BadRequestException
      ) {
        throw error;
      }
      throw new BadRequestException({
        code: 'QUOTE_REPRICE_FAILED',
        message: (error as Error).message || 'Could not verify live offer price.',
      });
    } finally {
      clearTimeout(timer);
    }
  }

  async getById(principal: Principal, quoteId: string) {
    if (!this.prisma.isConfigured()) {
      throw new ServiceUnavailableException({ code: 'DATABASE_NOT_CONFIGURED' });
    }
    const quote = await this.prisma.quote.findFirst({
      where: { id: quoteId, user: { identitySub: principal.subject } },
    });
    if (!quote) {
      throw new NotFoundException({ code: 'QUOTE_NOT_FOUND' });
    }
    return {
      quoteId: quote.id,
      status:
        quote.status === 'ACTIVE' && quote.expiresAt <= new Date()
          ? 'EXPIRED'
          : quote.status,
      productType: quote.productType,
      supplier: quote.supplier,
      currency: quote.currency,
      baseAmountMinor: (quote.supplierBaseMinor + quote.platformFeeMinor).toString(),
      mandatoryFeesMinor: quote.mandatoryFeesMinor.toString(),
      selectedExtrasMinor: quote.selectedExtrasMinor.toString(),
      totalMinor: quote.totalMinor.toString(),
      expiresAt: quote.expiresAt.toISOString(),
      terms: quote.termsSnapshot,
      summary: quote.resultSnapshot,
    };
  }
}
