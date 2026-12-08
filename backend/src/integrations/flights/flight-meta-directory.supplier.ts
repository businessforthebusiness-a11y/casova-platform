import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
import type {
  FlightBookingCommand,
  FlightSearchCommand,
  FlightSupplierPort,
  NormalizedFlightOffer,
  SupplierBookingResult,
} from '../flight-supplier.port.js';
import { plusMinutesIso } from '../money-utils.js';

@Injectable()
export class FlightMetaDirectorySupplier implements FlightSupplierPort {
  readonly id = 'flight_meta_portals';

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return this.config.get('ENABLE_OPEN_DATA_SOURCES', { infer: true });
  }

  search(command: FlightSearchCommand): Promise<NormalizedFlightOffer[]> {
    if (!this.isEnabled()) return Promise.resolve([]);
    const now = new Date();
    const expiresAt = plusMinutesIso(now, 180);
    const depCompact = command.departureDate.replace(/-/g, '').slice(2);
    const retCompact = command.returnDate?.replace(/-/g, '').slice(2);
    const originLow = command.origin.toLowerCase();
    const destLow = command.destination.toLowerCase();

    const portals = [
      {
        id: `skyscanner_${command.origin}_${command.destination}_${command.departureDate}`,
        label: 'Skyscanner Multi-Airline Search',
        carrier: 'Skyscanner',
        url: retCompact
          ? `https://www.skyscanner.net/transport/flights/${originLow}/${destLow}/${depCompact}/${retCompact}/?adults=${command.travellers}`
          : `https://www.skyscanner.net/transport/flights/${originLow}/${destLow}/${depCompact}/?adults=${command.travellers}`,
      },
      {
        id: `google_flights_${command.origin}_${command.destination}_${command.departureDate}`,
        label: 'Google Flights Live Route Compare',
        carrier: 'Google Flights',
        url: `https://www.google.com/travel/flights?q=Flights%20to%20${command.destination}%20from%20${command.origin}%20on%20${command.departureDate}${command.returnDate ? `%20through%20${command.returnDate}` : ''}`,
      },
      {
        id: `kiwi_${command.origin}_${command.destination}_${command.departureDate}`,
        label: 'Kiwi.com Virtual Interlining Routes',
        carrier: 'Kiwi.com',
        url: `https://www.kiwi.com/en/search/results/${originLow}/${destLow}/${command.departureDate}/${command.returnDate ?? 'no-return'}?adults=${command.travellers}`,
      },
      {
        id: `kayak_${command.origin}_${command.destination}_${command.departureDate}`,
        label: 'Kayak Global Fare Scanner',
        carrier: 'Kayak',
        url: `https://www.kayak.com/flights/${command.origin}-${command.destination}/${command.departureDate}${command.returnDate ? `/${command.returnDate}` : ''}/${command.travellers}adults`,
      },
      {
        id: `omio_${command.origin}_${command.destination}_${command.departureDate}`,
        label: 'Omio Europe Air + Rail Compare',
        carrier: 'Omio',
        url: `https://www.omio.com/flights/${originLow}/${destLow}`,
      },
    ];

    return Promise.resolve(
      portals.map((portal) => ({
        supplier: this.id,
        supplierOfferId: portal.id,
        sourceKind: 'OPEN_DIRECTORY' as const,
        bookingMode: 'EXTERNAL_REFERRAL' as const,
        externalUrl: portal.url,
        checkedAt: now.toISOString(),
        expiresAt,
        price: { amountMinor: 0n, currency: command.currency },
        mandatoryFees: { amountMinor: 0n, currency: command.currency },
        cabinClass: command.cabinClass ?? 'ECONOMY',
        segments: [
          {
            origin: command.origin,
            destination: command.destination,
            marketingCarrier: portal.carrier,
            flightNumber: 'COMPARE',
            departureAt: `${command.departureDate}T08:00:00Z`,
            arrivalAt: `${command.departureDate}T11:00:00Z`,
          },
        ],
        baggageSummary: `Compare real-time prices across ${portal.carrier} airlines & OTAs`,
        termsSnapshot: { directoryOnly: true, portal: portal.carrier },
        displaySnapshot: {
          airline: portal.label,
          pricingAvailable: false,
          sourceLabel: 'Multi-Site Live Redirect',
        },
      })),
    );
  }

  reprice(): Promise<NormalizedFlightOffer> {
    return Promise.reject(
      new Error('Directory comparison links must be booked on partner portal or via live API supplier.'),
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
