import type { SearchProvider } from './provider-search.js';

export const FLIGHT_SUPPLIER = Symbol('FLIGHT_SUPPLIER');
export const FLIGHT_SUPPLIERS = Symbol('FLIGHT_SUPPLIERS');

export type OfferSourceKind =
  | 'LIVE_API'
  | 'OPEN_GOVERNMENT'
  | 'OPEN_DIRECTORY'
  | 'PARTNER_DIRECT';

export interface FlightSearchCommand {
  market: 'IT' | 'FR' | 'GB';
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  travellers: number;
  currency: string;
  cabinClass?: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST';
  flexibleDays?: number;
  maxStops?: number;
  baggageRequired?: boolean;
}

export interface SupplierMoney {
  amountMinor: bigint;
  currency: string;
}

export interface NormalizedFlightOffer {
  supplier: string;
  supplierOfferId: string;
  sourceKind?: OfferSourceKind;
  bookingMode?: 'DIRECT_IN_APP' | 'EXTERNAL_REFERRAL';
  externalUrl?: string;
  checkedAt: string;
  expiresAt: string;
  /** Supplier base fare. Mandatory fees are added separately for comparison. */
  price: SupplierMoney;
  mandatoryFees: SupplierMoney;
  originalCurrency?: string;
  originalTotalMinor?: bigint;
  fxRateApplied?: number;
  cabinClass?: 'ECONOMY' | 'PREMIUM_ECONOMY' | 'BUSINESS' | 'FIRST';
  segments: readonly FlightSegment[];
  durationMinutes?: number;
  stops?: number;
  baggageIncluded?: boolean;
  cancellable?: boolean;
  baggageSummary: string;
  termsSnapshot: Record<string, unknown>;
  displaySnapshot: Record<string, unknown>;
}

export interface FlightSegment {
  origin: string;
  destination: string;
  marketingCarrier: string;
  flightNumber: string;
  departureAt: string;
  arrivalAt: string;
  durationMinutes?: number;
}

export interface TravellerData {
  givenName: string;
  familyName: string;
  dateOfBirth: string;
  email?: string;
  phoneNumber?: string;
  nationality?: string;
  travelDocument?: {
    number: string;
    issuingCountry: string;
    expiryDate: string;
  };
}

export interface SupplierBookingResult {
  supplierReference: string;
  status: 'PROCESSING' | 'CONFIRMED' | 'REJECTED' | 'UNKNOWN';
  ticketStatus: 'PENDING' | 'ISSUED' | 'FAILED';
  documentIds: string[];
}

export interface FlightBookingCommand {
  supplierOfferId: string;
  immutableClientReference: string;
  travellers: readonly TravellerData[];
  totalAmountMinor?: bigint;
  currency?: string;
}

export interface FlightSupplierPort
  extends SearchProvider<FlightSearchCommand, NormalizedFlightOffer> {
  isEnabled(): boolean;
  search(
    command: FlightSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer[]>;
  reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedFlightOffer>;
  createBooking(
    command: FlightBookingCommand,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult>;
  getBookingByClientReference(
    immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult | null>;
  getBookingStatus(
    supplierReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult['status']>;
  cancelBooking(
    supplierReference: string,
    immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<SupplierBookingResult>;
}
