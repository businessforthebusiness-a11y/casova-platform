import { Injectable, Logger, Optional } from '@nestjs/common';
import { CatalogService } from '../../catalog/catalog.service.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { GLOBAL_CITY_BY_SLUG, haversineKm } from '../../catalog/market-catalog.js';
import type {
  LodgingBookingCommand,
  LodgingBookingResult,
  LodgingSearchCommand,
  LodgingSupplierPort,
  NormalizedStayOffer,
} from '../lodging-supplier.port.js';
import { plusMinutesIso } from '../money-utils.js';

@Injectable()
export class DirectPartnerLodgingSupplier implements LodgingSupplierPort {
  readonly id = 'casova_verified_partners';
  private readonly logger = new Logger(DirectPartnerLodgingSupplier.name);

  constructor(
    private readonly prisma: PrismaService,
    @Optional() private readonly catalog?: CatalogService,
  ) {}

  isEnabled(): boolean {
    return this.prisma.isConfigured();
  }

  async search(
    command: LodgingSearchCommand,
  ): Promise<NormalizedStayOffer[]> {
    if (!this.isEnabled()) return [];
    const resolved = this.catalog
      ? await this.catalog.resolveCityLocation(command.city, command.market)
      : null;
    const city = resolved ?? GLOBAL_CITY_BY_SLUG[command.city.trim().toLowerCase()];

    try {
      const normalizedCity = command.city.trim();
      const cityCandidates = [
        ...new Set([normalizedCity, city?.slug].filter((v): v is string => Boolean(v))),
      ];
      const listings = await this.prisma.partnerListing.findMany({
        where: {
          ...(command.market !== 'WW' ? { market: command.market } : {}),
          city: { in: cityCandidates, mode: 'insensitive' },
          stayType: command.stayType,
          active: true,
        },
        take: 25,
        orderBy: { updatedAt: 'desc' },
      });

      const nights = Math.max(
        1,
        Math.round(
          (Date.parse(`${command.checkOut}T00:00:00Z`) -
            Date.parse(`${command.checkIn}T00:00:00Z`)) /
            86_400_000,
        ),
      );
      const months = Math.max(1, Math.round((nights / 30) * 10) / 10);
      const now = new Date();

      return listings.map((listing) => {
        const baseMinor =
          listing.nightlyRateMinor !== null
            ? listing.nightlyRateMinor * BigInt(nights)
            : listing.monthlyRentMinor !== null
              ? BigInt(Math.round(Number(listing.monthlyRentMinor) * months))
              : 0n;

        const upfrontMoveInMinor =
          listing.monthlyRentMinor !== null
            ? listing.monthlyRentMinor +
              listing.depositMinor +
              listing.mandatoryFeesMinor
            : baseMinor + listing.mandatoryFeesMinor;

        const distCenter =
          city && listing.lat !== null && listing.lon !== null
            ? haversineKm(listing.lat, listing.lon, city.lat, city.lon)
            : undefined;
        const distUni =
          listing.lat !== null &&
          listing.lon !== null &&
          command.universityLat !== undefined &&
          command.universityLon !== undefined
            ? haversineKm(
                listing.lat,
                listing.lon,
                command.universityLat,
                command.universityLon,
              )
            : undefined;

        return {
          supplier: this.id,
          supplierOfferId: listing.id,
          sourceKind: 'PARTNER_DIRECT',
          bookingMode: listing.instantBook
            ? 'DIRECT_IN_APP'
            : 'REQUEST_APPROVAL',
          pricingAvailable: baseMinor > 0n,
          checkedAt: (listing.verifiedAt ?? listing.updatedAt).toISOString(),
          expiresAt: plusMinutesIso(now, 60),
          supplierBaseMinor: baseMinor,
          currency: listing.currency,
          mandatoryFeesMinor: listing.mandatoryFeesMinor,
          depositMinor:
            listing.depositMinor > 0n ? listing.depositMinor : undefined,
          monthlyRentMinor: listing.monthlyRentMinor ?? undefined,
          upfrontMoveInMinor,
          propertyName: listing.title,
          propertyType: listing.propertyType,
          area:
            listing.area ??
            (city ? ('name' in city ? city.name : city.nameEn) : command.city),
          address: listing.address ?? undefined,
          lat: listing.lat ?? undefined,
          lon: listing.lon ?? undefined,
          distanceToCenterKm: distCenter,
          distanceToUniversityKm: distUni,
          rating: listing.verifiedAt ? 8.8 : 8.0,
          billsIncluded: listing.billsIncluded,
          cancellable: listing.cancellable,
          cancellationPolicy:
            listing.cancellationPolicy ??
            'Verified Casova partner policy shown prior to commitment',
          roomDescription: listing.description ?? undefined,
          amenities: Array.isArray(listing.amenitiesJson)
            ? (listing.amenitiesJson as string[])
            : [],
          photos: Array.isArray(listing.photosJson)
            ? (listing.photosJson as string[])
            : [],
          cancellationTerms: {
            listingId: listing.id,
            instantBook: listing.instantBook,
          },
          displaySnapshot: {
            sourceLabel: 'Casova Verified Partner',
          },
        };
      });
    } catch (error) {
      this.logger.warn(
        `Partner listing query skipped: ${(error as Error).message}`,
      );
      return [];
    }
  }

  async reprice(supplierOfferId: string): Promise<NormalizedStayOffer> {
    const listing = await this.prisma.partnerListing.findUnique({
      where: { id: supplierOfferId },
    });
    if (!listing || !listing.active) {
      throw new Error('PARTNER_LISTING_NOT_FOUND');
    }
    const baseMinor =
      listing.nightlyRateMinor ?? listing.monthlyRentMinor ?? 0n;
    const now = new Date();
    return {
      supplier: this.id,
      supplierOfferId: listing.id,
      sourceKind: 'PARTNER_DIRECT',
      bookingMode: listing.instantBook ? 'DIRECT_IN_APP' : 'REQUEST_APPROVAL',
      pricingAvailable: baseMinor > 0n,
      checkedAt: now.toISOString(),
      expiresAt: plusMinutesIso(now, 30),
      supplierBaseMinor: baseMinor,
      currency: listing.currency,
      mandatoryFeesMinor: listing.mandatoryFeesMinor,
      depositMinor: listing.depositMinor,
      monthlyRentMinor: listing.monthlyRentMinor ?? undefined,
      propertyName: listing.title,
      cancellationTerms: { listingId: listing.id },
      displaySnapshot: { sourceLabel: 'Casova Verified Partner' },
    };
  }

  async createBooking(
    command: LodgingBookingCommand,
  ): Promise<LodgingBookingResult> {
    const listing = await this.prisma.partnerListing
      .findUnique({ where: { id: command.supplierOfferId } })
      .catch(() => null);
    if (!listing || !listing.active) {
      return {
        supplierReference: command.immutableClientReference,
        status: 'REJECTED',
        documentIds: [],
      };
    }
    const ref = `PRT-${command.immutableClientReference.slice(0, 12)}`;
    if (listing.instantBook) {
      return {
        supplierReference: ref,
        status: 'CONFIRMED',
        documentIds: [`VCH-${ref}`],
      };
    }
    return {
      supplierReference: ref,
      status: 'PROCESSING',
      documentIds: [],
    };
  }

  getBookingByClientReference(): Promise<LodgingBookingResult | null> {
    return Promise.resolve(null);
  }

  cancelBooking(supplierReference: string): Promise<LodgingBookingResult> {
    return Promise.resolve({
      supplierReference,
      status: 'CONFIRMED',
      documentIds: [],
    });
  }
}
