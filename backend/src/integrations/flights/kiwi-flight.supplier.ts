import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
import type {
  FlightBookingCommand,
  FlightSearchCommand,
  FlightSupplierPort,
  NormalizedFlightOffer,
  SupplierBookingResult,
} from '../flight-supplier.port.js';
import { decimalToMinorUnits, plusMinutesIso } from '../money-utils.js';

interface KiwiFlightItem {
  id: string;
  price: number;
  deep_link?: string;
  duration?: { total?: number };
  airlines?: string[];
  bags_price?: Record<string, number>;
  baglimit?: { hand_weight?: number; hold_weight?: number };
  route?: Array<{
    flyFrom: string;
    flyTo: string;
    airline: string;
    flight_no: number;
    utc_departure: string;
    utc_arrival: string;
  }>;
}

@Injectable()
export class KiwiFlightSupplier implements FlightSupplierPort {
  readonly id = 'kiwi_tequila';
  private readonly logger = new Logger(KiwiFlightSupplier.name);

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.get('KIWI_TEQUILA_API_KEY', { infer: true }));
  }

  async search(
    command: FlightSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]> {
    const apiKey = this.config.get('KIWI_TEQUILA_API_KEY', { infer: true });
    if (!apiKey) return [];

    const formatDate = (iso: string) => {
      const [y, m, d] = iso.split('-');
      return `${d}/${m}/${y}`;
    };

    const params = new URLSearchParams({
      fly_from: command.origin,
      fly_to: command.destination,
      date_from: formatDate(command.departureDate),
      date_to: formatDate(command.departureDate),
      adults: String(command.travellers),
      curr: command.currency,
      limit: '25',
      sort: 'price',
      ...(command.returnDate
        ? {
            return_from: formatDate(command.returnDate),
            return_to: formatDate(command.returnDate),
          }
        : {}),
      ...(command.maxStops !== undefined
        ? { max_stopovers: String(command.maxStops) }
        : {}),
    });

    const response = await fetch(
      `https://api.tequila.kiwi.com/v2/search?${params.toString()}`,
      {
        headers: { apikey: apiKey, Accept: 'application/json' },
        signal,
      },
    );

    if (!response.ok) {
      this.logger.warn(`Kiwi Tequila HTTP ${response.status}`);
      throw new Error(`KIWI_HTTP_${response.status}`);
    }

    const json = (await response.json()) as { data?: KiwiFlightItem[] };
    const now = new Date();
    return (json.data ?? []).map((item) => {
      const totalMinor = decimalToMinorUnits(item.price);
      const segments = (item.route ?? []).map((r) => ({
        origin: r.flyFrom,
        destination: r.flyTo,
        marketingCarrier: r.airline,
        flightNumber: `${r.airline}${r.flight_no}`,
        departureAt: r.utc_departure,
        arrivalAt: r.utc_arrival,
      }));
      const stops = Math.max(0, segments.length - (command.returnDate ? 2 : 1));
      const holdIncluded = Boolean(item.baglimit?.hold_weight);
      return {
        supplier: this.id,
        supplierOfferId: item.id,
        sourceKind: 'LIVE_API',
        bookingMode: 'EXTERNAL_REFERRAL',
        externalUrl: item.deep_link,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 30),
        price: { amountMinor: totalMinor, currency: command.currency },
        mandatoryFees: { amountMinor: 0n, currency: command.currency },
        cabinClass: command.cabinClass ?? 'ECONOMY',
        segments,
        durationMinutes: item.duration?.total
          ? Math.round(item.duration.total / 60)
          : undefined,
        stops,
        baggageIncluded: holdIncluded,
        cancellable: false,
        baggageSummary: holdIncluded
          ? `Cabin + ${item.baglimit?.hold_weight}kg checked`
          : 'Cabin bag only (checked bag extra)',
        termsSnapshot: {
          deepLink: item.deep_link ?? null,
          virtualInterlining: stops > 0,
        },
        displaySnapshot: {
          airline: (item.airlines ?? []).join(', '),
        },
      };
    });
  }

  reprice(): Promise<NormalizedFlightOffer> {
    return Promise.reject(
      new Error('Kiwi referral offers are repriced on partner handoff.'),
    );
  }

  createBooking(command: FlightBookingCommand): Promise<SupplierBookingResult> {
    return Promise.resolve({
      supplierReference: command.immutableClientReference,
      status: 'REJECTED',
      ticketStatus: 'FAILED',
      documentIds: [],
    });
  }

  getBookingByClientReference(): Promise<SupplierBookingResult | null> {
    return Promise.resolve(null);
  }

  getBookingStatus(): Promise<SupplierBookingResult['status']> {
    return Promise.resolve('UNKNOWN');
  }

  cancelBooking(supplierReference: string): Promise<SupplierBookingResult> {
    return Promise.resolve({
      supplierReference,
      status: 'UNKNOWN',
      ticketStatus: 'FAILED',
      documentIds: [],
    });
  }
}
