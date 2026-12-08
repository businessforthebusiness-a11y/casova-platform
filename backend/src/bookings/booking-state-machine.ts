import { ConflictException } from '@nestjs/common';

export type BookingStatus =
  | 'CREATED'
  | 'AWAITING_PAYMENT'
  | 'PAYMENT_AUTHORIZED'
  | 'SUPPLIER_PROCESSING'
  | 'CONFIRMED'
  | 'COMPLETED'
  | 'CANCEL_PENDING'
  | 'CANCELLED'
  | 'FAILED'
  | 'MANUAL_REVIEW';

export type PaymentStatus =
  | 'CREATED'
  | 'REQUIRES_ACTION'
  | 'AUTHORIZED'
  | 'CAPTURED'
  | 'VOID_PENDING'
  | 'VOIDED'
  | 'REFUND_PENDING'
  | 'PARTIALLY_REFUNDED'
  | 'REFUNDED'
  | 'FAILED'
  | 'UNKNOWN';

export type SupplierStatus =
  | 'NOT_SUBMITTED'
  | 'SUBMITTING'
  | 'PROCESSING'
  | 'CONFIRMED'
  | 'REJECTED'
  | 'CANCEL_PENDING'
  | 'CANCELLED'
  | 'UNKNOWN';

const bookingTransitions: Record<BookingStatus, readonly BookingStatus[]> = {
  CREATED: [
    'AWAITING_PAYMENT',
    'PAYMENT_AUTHORIZED',
    'FAILED',
    'MANUAL_REVIEW',
  ],
  AWAITING_PAYMENT: [
    'PAYMENT_AUTHORIZED',
    'FAILED',
    'CANCEL_PENDING',
    'MANUAL_REVIEW',
  ],
  PAYMENT_AUTHORIZED: [
    'SUPPLIER_PROCESSING',
    'CANCEL_PENDING',
    'FAILED',
    'MANUAL_REVIEW',
  ],
  SUPPLIER_PROCESSING: [
    'CONFIRMED',
    'FAILED',
    'CANCEL_PENDING',
    'MANUAL_REVIEW',
  ],
  CONFIRMED: ['COMPLETED', 'CANCEL_PENDING', 'MANUAL_REVIEW'],
  COMPLETED: ['CANCEL_PENDING', 'MANUAL_REVIEW'],
  CANCEL_PENDING: ['CANCELLED', 'MANUAL_REVIEW'],
  CANCELLED: [],
  FAILED: [],
  MANUAL_REVIEW: ['CONFIRMED', 'COMPLETED', 'CANCELLED', 'FAILED'],
};

const paymentTransitions: Record<PaymentStatus, readonly PaymentStatus[]> = {
  CREATED: ['REQUIRES_ACTION', 'AUTHORIZED', 'FAILED', 'UNKNOWN'],
  REQUIRES_ACTION: ['AUTHORIZED', 'FAILED', 'UNKNOWN'],
  AUTHORIZED: ['CAPTURED', 'VOID_PENDING', 'UNKNOWN'],
  CAPTURED: ['REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'UNKNOWN'],
  VOID_PENDING: ['VOIDED', 'UNKNOWN'],
  VOIDED: [],
  REFUND_PENDING: ['PARTIALLY_REFUNDED', 'REFUNDED', 'UNKNOWN'],
  PARTIALLY_REFUNDED: ['REFUND_PENDING', 'REFUNDED', 'UNKNOWN'],
  REFUNDED: [],
  FAILED: [],
  UNKNOWN: [
    'REQUIRES_ACTION',
    'AUTHORIZED',
    'CAPTURED',
    'VOIDED',
    'REFUNDED',
    'FAILED',
  ],
};

const supplierTransitions: Record<SupplierStatus, readonly SupplierStatus[]> = {
  NOT_SUBMITTED: ['SUBMITTING'],
  SUBMITTING: ['PROCESSING', 'CONFIRMED', 'REJECTED', 'UNKNOWN'],
  PROCESSING: ['CONFIRMED', 'REJECTED', 'CANCEL_PENDING', 'UNKNOWN'],
  CONFIRMED: ['CANCEL_PENDING'],
  REJECTED: [],
  CANCEL_PENDING: ['CANCELLED', 'UNKNOWN'],
  CANCELLED: [],
  UNKNOWN: [
    'PROCESSING',
    'CONFIRMED',
    'REJECTED',
    'CANCEL_PENDING',
    'CANCELLED',
  ],
};

export function assertBookingTransition(
  current: BookingStatus,
  next: BookingStatus,
): void {
  assertTransition('booking', current, next, bookingTransitions);
}

export function assertPaymentTransition(
  current: PaymentStatus,
  next: PaymentStatus,
): void {
  assertTransition('payment', current, next, paymentTransitions);
}

export function assertSupplierTransition(
  current: SupplierStatus,
  next: SupplierStatus,
): void {
  assertTransition('supplier', current, next, supplierTransitions);
}

function assertTransition<T extends string>(
  entity: string,
  current: T,
  next: T,
  allowedTransitions: Readonly<Record<T, readonly T[]>>,
): void {
  if (current === next || !allowedTransitions[current].includes(next)) {
    throw new ConflictException({
      code: 'INVALID_STATE_TRANSITION',
      message: `The ${entity} cannot transition from ${current} to ${next}.`,
    });
  }
}
