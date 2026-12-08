export const PAYMENT_PROVIDER = Symbol('PAYMENT_PROVIDER');

export interface PaymentCommand {
  bookingReference: string;
  amountMinor: bigint;
  currency: string;
  idempotencyKey: string;
}

export interface VerifiedPaymentWebhook {
  providerEventId: string;
  providerPaymentId: string;
  paymentStatus:
    'AUTHORIZED' | 'CAPTURED' | 'VOIDED' | 'REFUNDED' | 'FAILED' | 'UNKNOWN';
}

export interface PaymentProviderPort {
  authorize(
    command: PaymentCommand,
    signal: AbortSignal,
  ): Promise<{
    providerPaymentId: string;
    status: 'AUTHORIZED' | 'REQUIRES_ACTION' | 'UNKNOWN';
    actionUrl?: string;
  }>;
  capture(
    providerPaymentId: string,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<void>;
  void(
    providerPaymentId: string,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<void>;
  refund(
    providerPaymentId: string,
    amountMinor: bigint,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<void>;
  verifyWebhook(
    rawBody: Uint8Array,
    headers: Readonly<Record<string, string | undefined>>,
  ): Promise<VerifiedPaymentWebhook>;
}
