import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import test from 'node:test';
import { ConfigService } from '@nestjs/config';
import type { BackendEnvironment } from '../src/config/environment.js';
import { searchAcrossProviders, SupplierSearchUnavailableError } from '../src/integrations/provider-search.js';
import { StripePaymentAdapter } from '../src/integrations/payments/stripe-payment.adapter.js';

function fakeConfig(overrides: Partial<BackendEnvironment>): ConfigService<BackendEnvironment, true> {
  return {
    get: (key: keyof BackendEnvironment) => overrides[key],
  } as unknown as ConfigService<BackendEnvironment, true>;
}

void test('searchAcrossProviders separates priced vs directory offers and handles partial failures', async () => {
  const now = new Date();
  const future = new Date(now.getTime() + 600_000).toISOString();

  const batch = await searchAcrossProviders({
    providers: [
      {
        id: 'priced_supplier',
        isEnabled: () => true,
        search: async () => [
          {
            id: 'p1',
            currency: 'EUR',
            priced: true,
            expiresAt: future,
          },
        ],
      },
      {
        id: 'directory_supplier',
        isEnabled: () => true,
        search: async () => [
          {
            id: 'd1',
            currency: 'EUR',
            priced: false,
            expiresAt: future,
          },
        ],
      },
      {
        id: 'failing_supplier',
        isEnabled: () => true,
        search: async () => {
          throw new Error('upstream 502');
        },
      },
      {
        id: 'unconfigured_supplier',
        isEnabled: () => false,
        search: async () => [],
      },
    ],
    command: {},
    currency: 'EUR',
    getCurrency: (o) => o.currency,
    getIdentity: (o) => o.id,
    isCurrentlyValid: (o, refNow) => Date.parse(o.expiresAt) > refNow.getTime(),
    isPriced: (o) => o.priced,
  });

  assert.equal(batch.partial, true);
  assert.equal(batch.offers.length, 1);
  assert.equal(batch.offers[0].id, 'p1');
  assert.equal(batch.directoryOffers.length, 1);
  assert.equal(batch.directoryOffers[0].id, 'd1');
  assert.equal(batch.providers.find((p) => p.provider === 'unconfigured_supplier')?.state, 'NOT_CONFIGURED');
  assert.equal(batch.providers.find((p) => p.provider === 'failing_supplier')?.state, 'FAILED');
});

void test('searchAcrossProviders throws SUPPLIERS_NOT_CONFIGURED when all providers are disabled', async () => {
  await assert.rejects(
    () =>
      searchAcrossProviders({
        providers: [
          { id: 'duffel', isEnabled: () => false, search: async () => [] },
        ],
        command: {},
        currency: 'EUR',
        getCurrency: () => 'EUR',
        getIdentity: () => '1',
        isCurrentlyValid: () => true,
      }),
    (err: unknown) =>
      err instanceof SupplierSearchUnavailableError &&
      err.code === 'SUPPLIERS_NOT_CONFIGURED',
  );
});

void test('StripePaymentAdapter verifies valid HMAC webhook signatures and rejects forged payloads', async () => {
  const secret = 'whsec_test_secret_casova_123';
  const adapter = new StripePaymentAdapter(
    fakeConfig({ STRIPE_WEBHOOK_SECRET: secret, STRIPE_SECRET_KEY: 'sk_test_123' }),
  );

  const payload = JSON.stringify({
    id: 'evt_123',
    type: 'payment_intent.amount_capturable_updated',
    data: { object: { id: 'pi_456' } },
  });
  const ts = '1760000000';
  const sig = createHmac('sha256', secret)
    .update(`${ts}.${payload}`)
    .digest('hex');

  const verified = await adapter.verifyWebhook(Buffer.from(payload, 'utf8'), {
    'stripe-signature': `t=${ts},v1=${sig}`,
  });

  assert.equal(verified.providerEventId, 'evt_123');
  assert.equal(verified.providerPaymentId, 'pi_456');
  assert.equal(verified.paymentStatus, 'AUTHORIZED');

  await assert.rejects(() =>
    adapter.verifyWebhook(Buffer.from(payload, 'utf8'), {
      'stripe-signature': `t=${ts},v1=deadbeef`,
    }),
  );

  const csPayload = JSON.stringify({
    id: 'evt_cs_1',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_999', payment_intent: 'pi_999', payment_status: 'unpaid' } },
  });
  const csSig = createHmac('sha256', secret)
    .update(`${ts}.${csPayload}`)
    .digest('hex');
  const csVerified = await adapter.verifyWebhook(Buffer.from(csPayload, 'utf8'), {
    'stripe-signature': `t=${ts},v1=${csSig}`,
  });
  assert.equal(csVerified.sessionId, 'cs_test_999');
  assert.equal(csVerified.providerPaymentId, 'pi_999');
  assert.equal(csVerified.paymentStatus, 'AUTHORIZED');
});
