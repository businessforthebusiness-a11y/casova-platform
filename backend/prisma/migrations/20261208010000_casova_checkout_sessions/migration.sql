ALTER TABLE "payment_attempts"
  ADD COLUMN IF NOT EXISTS "provider_checkout_session_id" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "checkout_url" TEXT;

CREATE INDEX IF NOT EXISTS "payment_attempts_provider_checkout_session_id_idx"
  ON "payment_attempts"("provider_checkout_session_id");

ALTER TABLE "arrival_service_orders"
  ADD COLUMN IF NOT EXISTS "payment_status" VARCHAR(32) NOT NULL DEFAULT 'UNPAID',
  ADD COLUMN IF NOT EXISTS "stripe_checkout_session_id" VARCHAR(255),
  ADD COLUMN IF NOT EXISTS "checkout_url" TEXT;
