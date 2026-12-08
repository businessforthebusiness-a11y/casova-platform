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

interface SerpFlightGroup {
  flights?: Array<{
    departure_airport?: { id?: string; time?: string };
    arrival_airport?: { id?: string; time?: string };
    airline?: string;
    flight_number?: string;
    duration?: number;
    travel_class?: string;
  }>;
  total_duration?: number;
  price?: number;
  booking_token?: string;
}

@Injectable()
export class SerpApiFlightsSupplier implements FlightSupplierPort {
  readonly id = 'google_flights_serpapi';
  private readonly logger = new Logger(SerpApiFlightsSupplier.name);

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.get('SERPAPI_API_KEY', { infer: true }));
  }

  async search(
    command: FlightSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]> {
    const apiKey = this.config.get('SERPAPI_API_KEY', { infer: true });
    if (!apiKey) return [];

    const travelClassMap: Record<string, string> = {
      ECONOMY: '1',
      PREMIUM_ECONOMY: '2',
      BUSINESS: '3',
      FIRST: '4',
    };

    const params = new URLSearchParams({
      engine: 'google_flights',
      departure_id: command.origin,
      arrival_id: command.destination,
      outbound_date: command.departureDate,
      ...(command.returnDate ? { return_date: command.returnDate } : {}),
      type: command.returnDate ? '1' : '2',
      adults: String(command.travellers),
      currency: command.currency,
      travel_class: travelClassMap[command.cabinClass ?? 'ECONOMY'] ?? '1',
      api_key: apiKey,
    });

    const response = await fetch(
      `https://serpapi.com/search.json?${params.toString()}`,
      { signal },
    );
    if (!response.ok) {
      this.logger.warn(`SerpApi Google Flights HTTP ${response.status}`);
      throw new Error(`SERPAPI_HTTP_${response.status}`);
    }

    const json = (await response.json()) as {
      best_flights?: SerpFlightGroup[];
      other_flights?: SerpFlightGroup[];
      search_metadata?: { google_flights_url?: string };
    };
    const combined = [
      ...(json.best_flights ?? []),
      ...(json.other_flights ?? []),
    ];
    const now = new Date();
    const fallbackUrl = json.search_metadata?.google_flights_url;

    return combined
      .filter((group) => typeof group.price === 'number' && group.price > 0)
      .slice(0, 25)
      .map((group, idx) => {
        const totalMinor = decimalToMinorUnits(group.price!);
        const segments = (group.flights ?? []).map((f) => ({
          origin: f.departure_airport?.id ?? command.origin,
          destination: f.arrival_airport?.id ?? command.destination,
          marketingCarrier: f.airline ?? 'Airline',
          flightNumber: f.flight_number ?? '',
          departureAt: f.departure_airport?.time ?? command.departureDate,
          arrivalAt: f.arrival_airport?.time ?? command.departureDate,
          durationMinutes: f.duration,
        }));
        return {
          supplier: this.id,
          supplierOfferId: group.booking_token ?? `gf_${idx}_${group.price}`,
          sourceKind: 'LIVE_API',
          bookingMode: 'EXTERNAL_REFERRAL',
          externalUrl: fallbackUrl,
          checkedAt: now.toISOString(),
          expiresAt: plusMinutesIso(now, 30),
          price: { amountMinor: totalMinor, currency: command.currency },
          mandatoryFees: { amountMinor: 0n, currency: command.currency },
          cabinClass: command.cabinClass ?? 'ECONOMY',
          segments,
          durationMinutes: group.total_duration,
          stops: Math.max(0, segments.length - 1),
          baggageIncluded: false,
          cancellable: false,
          baggageSummary: 'Check fare baggage rules before booking',
          termsSnapshot: { googleFlightsUrl: fallbackUrl ?? null },
          displaySnapshot: { airline: segments[0]?.marketingCarrier ?? 'Airline' },
        };
      });
  }

  reprice(): Promise<NormalizedFlightOffer> {
    return Promise.reject(
      new Error('Referral prices are verified directly with the carrier/OTA.'),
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
