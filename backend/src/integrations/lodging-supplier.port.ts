import type { OfferSourceKind } from './flight-supplier.port.js';
import type { SearchProvider } from './provider-search.js';

export const LODGING_SUPPLIER = Symbol('LODGING_SUPPLIER');
export const LODGING_SUPPLIERS = Symbol('LODGING_SUPPLIERS');

export type StayBookingMode =
  | 'DIRECT_IN_APP'
  | 'REQUEST_APPROVAL'
  | 'EXTERNAL_OFFICIAL_PORTAL'
  | 'DIRECTORY_INFO';

export interface LodgingSearchCommand {
  market: 'IT' | 'FR' | 'GB';
  city: string;
  stayType: 'SHORT_STAY' | 'STUDENT_HOUSING' | 'LONG_TERM';
  checkIn: string;
  checkOut: string;
  guests: number;
  currency: string;
  maxBudgetMinor?: bigint;
  billsIncludedOnly?: boolean;
  cancellableOnly?: boolean;
  universityLat?: number;
  universityLon?: number;
}

export interface NormalizedStayOffer {
  supplier: string;
  supplierOfferId: string;
  sourceKind?: OfferSourceKind;
  bookingMode?: StayBookingMode;
  pricingAvailable?: boolean;
  externalUrl?: string;
  checkedAt: string;
  expiresAt: string;
  /** Supplier base price for the full requested stay (or monthly rent when monthlyRentMinor is set). */
  supplierBaseMinor: bigint;
  currency: string;
  mandatoryFeesMinor: bigint;
  depositMinor?: bigint;
  monthlyRentMinor?: bigint;
  upfrontMoveInMinor?: bigint;
  originalCurrency?: string;
  originalTotalMinor?: bigint;
  fxRateApplied?: number;
  propertyName: string;
  propertyType?: string;
  area?: string;
  address?: string;
  lat?: number;
  lon?: number;
  distanceToCenterKm?: number;
  distanceToUniversityKm?: number;
  rating?: number;
  stars?: number;
  billsIncluded?: boolean;
  cancellationPolicy?: string;
  cancellable?: boolean;
  roomDescription?: string;
  amenities?: readonly string[];
  photos?: readonly string[];
  contactPhone?: string;
  contactEmail?: string;
  cancellationTerms: Record<string, unknown>;
  displaySnapshot: Record<string, unknown>;
}

export interface LodgingBookingCommand {
  supplierOfferId: string;
  immutableClientReference: string;
  leadGuest: { givenName: string; familyName: string; email?: string };
  guestCount: number;
  checkIn?: string;
  checkOut?: string;
}

export interface LodgingBookingResult {
  supplierReference: string;
  status: 'PROCESSING' | 'CONFIRMED' | 'REJECTED' | 'UNKNOWN';
  documentIds: string[];
}

export interface LodgingSupplierPort
  extends SearchProvider<LodgingSearchCommand, NormalizedStayOffer> {
  isEnabled(): boolean;
  search(
    command: LodgingSearchCommand,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer[]>;
  reprice(
    supplierOfferId: string,
    signal: AbortSignal,
  ): Promise<NormalizedStayOffer>;
  createBooking(
    command: LodgingBookingCommand,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult>;
  getBookingByClientReference(
    immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult | null>;
  cancelBooking(
    supplierReference: string,
    immutableClientReference: string,
    signal: AbortSignal,
  ): Promise<LodgingBookingResult>;
}
