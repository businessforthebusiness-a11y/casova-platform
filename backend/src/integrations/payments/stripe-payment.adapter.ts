import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
import type {
  PaymentCommand,
  PaymentProviderPort,
  VerifiedPaymentWebhook,
} from '../payment-provider.port.js';

@Injectable()
export class StripePaymentAdapter implements PaymentProviderPort {
  readonly id = 'stripe';
  private readonly logger = new Logger(StripePaymentAdapter.name);
  private readonly baseUrl = 'https://api.stripe.com/v1';

  constructor(
    private readonly config: ConfigService<BackendEnvironment, true>,
  ) {}

  isEnabled(): boolean {
    return Boolean(this.config.get('STRIPE_SECRET_KEY', { infer: true }));
  }

  private authHeader(): string {
    const secret = this.config.get('STRIPE_SECRET_KEY', { infer: true });
    if (!secret) throw new Error('STRIPE_SECRET_KEY is not configured.');
    return `Bearer ${secret}`;
  }

  async authorize(
    command: PaymentCommand,
    signal: AbortSignal,
  ): Promise<{
    providerPaymentId: string;
    status: 'AUTHORIZED' | 'REQUIRES_ACTION' | 'UNKNOWN';
    actionUrl?: string;
    clientSecret?: string;
  }> {
    const body = new URLSearchParams({
      amount: command.amountMinor.toString(),
      currency: command.currency.toLowerCase(),
      capture_method: 'manual',
      'automatic_payment_methods[enabled]': 'true',
      'metadata[booking_reference]': command.bookingReference,
    });

    const res = await fetch(`${this.baseUrl}/payment_intents`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': command.idempotencyKey,
      },
      body: body.toString(),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      this.logger.warn(`Stripe authorize HTTP ${res.status}: ${errText.slice(0, 160)}`);
      return { providerPaymentId: command.idempotencyKey, status: 'UNKNOWN' };
    }

    const json = (await res.json()) as {
      id: string;
      status: string;
      client_secret?: string;
      next_action?: { redirect_to_url?: { url?: string } };
    };

    const mappedStatus =
      json.status === 'requires_capture' || json.status === 'succeeded'
        ? 'AUTHORIZED'
        : 'REQUIRES_ACTION';

    return {
      providerPaymentId: json.id,
      status: mappedStatus,
      actionUrl: json.next_action?.redirect_to_url?.url,
      clientSecret: json.client_secret,
    };
  }

  async capture(
    providerPaymentId: string,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/payment_intents/${encodeURIComponent(providerPaymentId)}/capture`,
      {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(),
          'Idempotency-Key': idempotencyKey,
        },
        signal,
      },
    );
    if (!res.ok) {
      throw new Error(`STRIPE_CAPTURE_HTTP_${res.status}`);
    }
  }

  async void(
    providerPaymentId: string,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<void> {
    const res = await fetch(
      `${this.baseUrl}/payment_intents/${encodeURIComponent(providerPaymentId)}/cancel`,
      {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(),
          'Idempotency-Key': idempotencyKey,
        },
        signal,
      },
    );
    if (!res.ok) {
      throw new Error(`STRIPE_VOID_HTTP_${res.status}`);
    }
  }

  async refund(
    providerPaymentId: string,
    amountMinor: bigint,
    idempotencyKey: string,
    signal: AbortSignal,
  ): Promise<void> {
    const body = new URLSearchParams({
      payment_intent: providerPaymentId,
      amount: amountMinor.toString(),
    });
    const res = await fetch(`${this.baseUrl}/refunds`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': idempotencyKey,
      },
      body: body.toString(),
      signal,
    });
    if (!res.ok) {
      throw new Error(`STRIPE_REFUND_HTTP_${res.status}`);
    }
  }

  verifyWebhook(
    rawBody: Uint8Array,
    headers: Readonly<Record<string, string | undefined>>,
  ): Promise<VerifiedPaymentWebhook> {
    const secret = this.config.get('STRIPE_WEBHOOK_SECRET', { infer: true });
    if (!secret) {
      return Promise.reject(new Error('STRIPE_WEBHOOK_SECRET_NOT_CONFIGURED'));
    }

    const sigHeader = headers['stripe-signature'];
    if (!sigHeader) {
      return Promise.reject(new Error('MISSING_STRIPE_SIGNATURE'));
    }

    const parts = Object.fromEntries(
      sigHeader.split(',').map((pair) => {
        const [k, v] = pair.split('=');
        return [k?.trim(), v?.trim()];
      }),
    );
    const timestamp = parts['t'];
    const signature = parts['v1'];
    if (!timestamp || !signature) {
      return Promise.reject(new Error('MALFORMED_STRIPE_SIGNATURE'));
    }

    const payloadString = Buffer.from(rawBody).toString('utf8');
    const signedPayload = `${timestamp}.${payloadString}`;
    const expected = createHmac('sha256', secret)
      .update(signedPayload)
      .digest('hex');

    const sigBuf = Buffer.from(signature, 'hex');
    const expBuf = Buffer.from(expected, 'hex');
    if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
      return Promise.reject(new Error('INVALID_STRIPE_SIGNATURE'));
    }

    const event = JSON.parse(payloadString) as {
      id: string;
      type: string;
      data?: { object?: { id?: string; payment_intent?: string } };
    };
    const obj = event.data?.object;
    const providerPaymentId = obj?.payment_intent ?? obj?.id ?? 'unknown';

    let paymentStatus: VerifiedPaymentWebhook['paymentStatus'] = 'UNKNOWN';
    if (event.type === 'payment_intent.amount_capturable_updated') {
      paymentStatus = 'AUTHORIZED';
    } else if (event.type === 'payment_intent.succeeded') {
      paymentStatus = 'CAPTURED';
    } else if (event.type === 'payment_intent.canceled') {
      paymentStatus = 'VOIDED';
    } else if (event.type === 'charge.refunded') {
      paymentStatus = 'REFUNDED';
    } else if (event.type === 'payment_intent.payment_failed') {
      paymentStatus = 'FAILED';
    }

    return Promise.resolve({
      providerEventId: event.id,
      providerPaymentId,
      paymentStatus,
    });
  }
}
