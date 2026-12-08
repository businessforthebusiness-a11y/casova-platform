import { createHmac, timingSafeEqual } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../../config/environment.js';
import type {
  PaymentCommand,
  PaymentProviderPort,
  VerifiedPaymentWebhook,
} from '../payment-provider.port.js';

export interface StripeCheckoutSessionCommand {
  bookingReference: string;
  productTitle: string;
  amountMinor: bigint;
  currency: string;
  idempotencyKey: string;
  customerEmail?: string | null;
  manualCapture?: boolean;
  kind?: 'booking' | 'service';
}

export interface StripeCheckoutSessionResult {
  sessionId: string;
  checkoutUrl: string;
  paymentIntentId?: string;
}

export interface StripeSessionVerification {
  sessionId: string;
  paymentIntentId?: string;
  paymentStatus:
    | 'AUTHORIZED'
    | 'CAPTURED'
    | 'REQUIRES_ACTION'
    | 'VOIDED'
    | 'FAILED'
    | 'UNKNOWN';
}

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

  async createCheckoutSession(
    command: StripeCheckoutSessionCommand,
    signal: AbortSignal,
  ): Promise<StripeCheckoutSessionResult> {
    const returnBase = this.config
      .get('BOOKING_RETURN_BASE_URL', { infer: true })
      .replace(/\/$/, '');
    const successUrl = `${returnBase}/booking-success.html?ref=${encodeURIComponent(command.bookingReference)}&kind=${command.kind ?? 'booking'}&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${returnBase}/booking-cancelled.html?ref=${encodeURIComponent(command.bookingReference)}`;

    const params = new URLSearchParams({
      mode: 'payment',
      'payment_method_types[0]': 'card',
      client_reference_id: command.bookingReference,
      success_url: successUrl,
      cancel_url: cancelUrl,
      'line_items[0][quantity]': '1',
      'line_items[0][price_data][currency]': command.currency.toLowerCase(),
      'line_items[0][price_data][unit_amount]': command.amountMinor.toString(),
      'line_items[0][price_data][product_data][name]': command.productTitle,
      'metadata[booking_reference]': command.bookingReference,
      'payment_intent_data[capture_method]':
        command.manualCapture === false ? 'automatic' : 'manual',
      'payment_intent_data[metadata][booking_reference]':
        command.bookingReference,
    });
    if (command.customerEmail) {
      params.set('customer_email', command.customerEmail);
    }

    const res = await fetch(`${this.baseUrl}/checkout/sessions`, {
      method: 'POST',
      headers: {
        Authorization: this.authHeader(),
        'Content-Type': 'application/x-www-form-urlencoded',
        'Idempotency-Key': command.idempotencyKey,
      },
      body: params.toString(),
      signal,
    });

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      this.logger.warn(
        `Stripe checkout session HTTP ${res.status}: ${errText.slice(0, 180)}`,
      );
      throw new Error(`STRIPE_CHECKOUT_HTTP_${res.status}`);
    }

    const json = (await res.json()) as {
      id: string;
      url?: string;
      payment_intent?: string;
    };
    if (!json.url) {
      throw new Error('STRIPE_CHECKOUT_URL_MISSING');
    }

    return {
      sessionId: json.id,
      checkoutUrl: json.url,
      paymentIntentId: json.payment_intent ?? undefined,
    };
  }

  async retrieveCheckoutSession(
    sessionId: string,
    signal: AbortSignal,
  ): Promise<StripeSessionVerification> {
    const res = await fetch(
      `${this.baseUrl}/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=payment_intent`,
      {
        method: 'GET',
        headers: { Authorization: this.authHeader() },
        signal,
      },
    );
    if (!res.ok) {
      throw new Error(`STRIPE_SESSION_RETRIEVE_HTTP_${res.status}`);
    }

    const json = (await res.json()) as {
      id: string;
      status?: string;
      payment_status?: string;
      payment_intent?:
        | string
        | { id?: string; status?: string };
    };
    const piObj =
      typeof json.payment_intent === 'object' && json.payment_intent !== null
        ? json.payment_intent
        : undefined;
    const piId =
      typeof json.payment_intent === 'string'
        ? json.payment_intent
        : piObj?.id;
    const piStatus = piObj?.status;

    let paymentStatus: StripeSessionVerification['paymentStatus'] =
      'REQUIRES_ACTION';
    if (piStatus === 'requires_capture') {
      paymentStatus = 'AUTHORIZED';
    } else if (piStatus === 'succeeded' || json.payment_status === 'paid') {
      paymentStatus = 'CAPTURED';
    } else if (piStatus === 'canceled' || json.status === 'expired') {
      paymentStatus = 'VOIDED';
    } else if (piStatus === 'requires_payment_method') {
      paymentStatus = 'REQUIRES_ACTION';
    }

    return {
      sessionId: json.id,
      paymentIntentId: piId,
      paymentStatus,
    };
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
  ): Promise<VerifiedPaymentWebhook & { sessionId?: string }> {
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
      data?: {
        object?: {
          id?: string;
          payment_intent?: string;
          payment_status?: string;
        };
      };
    };
    const obj = event.data?.object;
    const isCheckoutSession = event.type.startsWith('checkout.session.');
    const sessionId = isCheckoutSession ? obj?.id : undefined;
    const providerPaymentId = obj?.payment_intent ?? obj?.id ?? 'unknown';

    let paymentStatus: VerifiedPaymentWebhook['paymentStatus'] = 'UNKNOWN';
    if (event.type === 'checkout.session.completed') {
      paymentStatus =
        obj?.payment_status === 'paid' ? 'CAPTURED' : 'AUTHORIZED';
    } else if (event.type === 'checkout.session.expired') {
      paymentStatus = 'VOIDED';
    } else if (event.type === 'payment_intent.amount_capturable_updated') {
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
      sessionId,
      paymentStatus,
    });
  }
}
