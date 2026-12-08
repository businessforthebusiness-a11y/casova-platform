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

interface TravelpayoutsItem {
  airline: string;
  flight_number: string;
  origin: string;
  destination: string;
  origin_airport: string;
  destination_airport: string;
  departure_at: string;
  return_at?: string;
  duration_to: number;
  transfers: number;
  price: number;
  link: string;
}

@Injectable()
export class TravelpayoutsFlightSupplier implements FlightSupplierPort {
  readonly id = 'travelpayouts_aviasales';
  private readonly logger = new Logger(TravelpayoutsFlightSupplier.name);

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.get('TRAVELPAYOUTS_TOKEN', { infer: true }));
  }

  async search(
    command: FlightSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]> {
    const token = this.config.get('TRAVELPAYOUTS_TOKEN', { infer: true });
    if (!token) return [];

    const params = new URLSearchParams({
      origin: command.origin,
      destination: command.destination,
      departure_at: command.departureDate,
      ...(command.returnDate ? { return_at: command.returnDate } : {}),
      currency: command.currency.toLowerCase(),
      sorting: 'price',
      one_way: command.returnDate ? 'false' : 'true',
      limit: '25',
      token,
    });

    const response = await fetch(
      `https://api.travelpayouts.com/aviasales/v3/prices_for_dates?${params.toString()}`,
      { headers: { Accept: 'application/json' }, signal },
    );

    if (!response.ok) {
      this.logger.warn(`Travelpayouts HTTP ${response.status}`);
      throw new Error(`TRAVELPAYOUTS_HTTP_${response.status}`);
    }

    const json = (await response.json()) as { data?: TravelpayoutsItem[] };
    const now = new Date();
    return (json.data ?? []).map((item, idx) => {
      const totalMinor =
        decimalToMinorUnits(item.price) * BigInt(command.travellers);
      return {
        supplier: this.id,
        supplierOfferId: `${item.airline}_${item.flight_number}_${item.departure_at}_${idx}`,
        sourceKind: 'LIVE_API',
        bookingMode: 'EXTERNAL_REFERRAL',
        externalUrl: `https://www.aviasales.com${item.link}`,
        checkedAt: now.toISOString(),
        expiresAt: plusMinutesIso(now, 30),
        price: { amountMinor: totalMinor, currency: command.currency },
        mandatoryFees: { amountMinor: 0n, currency: command.currency },
        cabinClass: 'ECONOMY',
        segments: [
          {
            origin: item.origin_airport || command.origin,
            destination: item.destination_airport || command.destination,
            marketingCarrier: item.airline,
            flightNumber: `${item.airline}${item.flight_number}`,
            departureAt: item.departure_at,
            arrivalAt: item.departure_at,
            durationMinutes: item.duration_to,
          },
        ],
        durationMinutes: item.duration_to,
        stops: item.transfers,
        baggageIncluded: false,
        cancellable: false,
        baggageSummary: 'Verify baggage allowance on partner site',
        termsSnapshot: { externalPartnerUrl: `https://www.aviasales.com${item.link}` },
        displaySnapshot: { airline: item.airline },
      };
    });
  }

  reprice(): Promise<NormalizedFlightOffer> {
    return Promise.reject(
      new Error('Travelpayouts partner prices are confirmed at checkout.'),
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
