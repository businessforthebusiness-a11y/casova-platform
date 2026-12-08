-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "ProductType" AS ENUM ('FLIGHT', 'LODGING', 'STUDENT_HOUSING', 'TRANSFER');

-- CreateEnum
CREATE TYPE "QuoteStatus" AS ENUM ('ACTIVE', 'PRICE_CHANGED', 'EXPIRED', 'CONSUMED');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('CREATED', 'AWAITING_PAYMENT', 'PAYMENT_AUTHORIZED', 'SUPPLIER_PROCESSING', 'CONFIRMED', 'COMPLETED', 'CANCEL_PENDING', 'CANCELLED', 'FAILED', 'MANUAL_REVIEW');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('CREATED', 'REQUIRES_ACTION', 'AUTHORIZED', 'CAPTURED', 'VOID_PENDING', 'VOIDED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED', 'FAILED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'SUCCEEDED', 'FAILED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "SupplierStatus" AS ENUM ('NOT_SUBMITTED', 'SUBMITTING', 'PROCESSING', 'CONFIRMED', 'REJECTED', 'CANCEL_PENDING', 'CANCELLED', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "TicketStatus" AS ENUM ('NOT_REQUIRED', 'PENDING', 'ISSUED', 'FAILED');

-- CreateEnum
CREATE TYPE "OutboxStatus" AS ENUM ('PENDING', 'PROCESSING', 'PUBLISHED', 'DEAD_LETTERED');

-- CreateEnum
CREATE TYPE "IdempotencyStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'UNKNOWN');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "identity_sub" VARCHAR(255) NOT NULL,
    "email" VARCHAR(320),
    "locale" VARCHAR(8) NOT NULL DEFAULT 'en',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "guest_session_hash" VARCHAR(128),
    "product_type" "ProductType" NOT NULL,
    "supplier" VARCHAR(80) NOT NULL,
    "supplier_offer_id" VARCHAR(255) NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "supplier_base_minor" BIGINT NOT NULL,
    "mandatory_fees_minor" BIGINT NOT NULL,
    "selected_extras_minor" BIGINT NOT NULL DEFAULT 0,
    "platform_fee_minor" BIGINT NOT NULL DEFAULT 0,
    "total_minor" BIGINT NOT NULL,
    "status" "QuoteStatus" NOT NULL DEFAULT 'ACTIVE',
    "price_checked_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "terms_snapshot" JSONB NOT NULL,
    "result_snapshot" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "public_reference" VARCHAR(32) NOT NULL,
    "user_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "product_type" "ProductType" NOT NULL,
    "booking_status" "BookingStatus" NOT NULL DEFAULT 'CREATED',
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "supplier_status" "SupplierStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
    "ticket_status" "TicketStatus" NOT NULL DEFAULT 'NOT_REQUIRED',
    "currency" CHAR(3) NOT NULL,
    "total_minor" BIGINT NOT NULL,
    "supplier" VARCHAR(80) NOT NULL,
    "supplier_reference" VARCHAR(255),
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "provider" VARCHAR(80) NOT NULL,
    "provider_payment_id" VARCHAR(255),
    "provider_idempotency_key" VARCHAR(255) NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'CREATED',
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "authorized_at" TIMESTAMPTZ(6),
    "captured_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refund_attempts" (
    "id" UUID NOT NULL,
    "payment_attempt_id" UUID NOT NULL,
    "provider" VARCHAR(80) NOT NULL,
    "provider_refund_id" VARCHAR(255),
    "provider_idempotency_key" VARCHAR(255) NOT NULL,
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "succeeded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "refund_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_attempts" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "supplier" VARCHAR(80) NOT NULL,
    "supplier_reference" VARCHAR(255) NOT NULL,
    "status" "SupplierStatus" NOT NULL DEFAULT 'NOT_SUBMITTED',
    "request_fingerprint" CHAR(64) NOT NULL,
    "response_code" VARCHAR(80),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "booking_documents" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "kind" VARCHAR(40) NOT NULL,
    "supplier_document_id" VARCHAR(255),
    "private_storage_key" VARCHAR(512) NOT NULL,
    "checksum_sha256" CHAR(64) NOT NULL,
    "issued_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "booking_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_records" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "scope" VARCHAR(120) NOT NULL,
    "operation" VARCHAR(160) NOT NULL,
    "key_hash" CHAR(64) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "response_code" INTEGER,
    "response_body" JSONB,
    "status" "IdempotencyStatus" NOT NULL DEFAULT 'PROCESSING',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "completed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "webhook_receipts" (
    "id" UUID NOT NULL,
    "provider" VARCHAR(80) NOT NULL,
    "provider_event_id" VARCHAR(255) NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "received_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMPTZ(6),
    "processing_error_code" VARCHAR(80),

    CONSTRAINT "webhook_receipts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" UUID NOT NULL,
    "event_type" VARCHAR(120) NOT NULL,
    "aggregate_type" VARCHAR(80) NOT NULL,
    "aggregate_id" UUID NOT NULL,
    "payload" JSONB NOT NULL,
    "status" "OutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_at" TIMESTAMPTZ(6),
    "published_at" TIMESTAMPTZ(6),
    "last_error_code" VARCHAR(80),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbox_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "event_type" VARCHAR(80) NOT NULL,
    "idempotency_key" VARCHAR(255) NOT NULL,
    "debit_account_code" VARCHAR(80) NOT NULL,
    "credit_account_code" VARCHAR(80) NOT NULL,
    "amount_minor" BIGINT NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "external_reference" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "journal_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "actor_type" VARCHAR(32) NOT NULL,
    "action" VARCHAR(120) NOT NULL,
    "target_type" VARCHAR(80) NOT NULL,
    "target_id" VARCHAR(120),
    "correlation_id" VARCHAR(80) NOT NULL,
    "metadata" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_identity_sub_key" ON "users"("identity_sub");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "quotes_user_id_created_at_idx" ON "quotes"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "quotes_guest_session_hash_created_at_idx" ON "quotes"("guest_session_hash", "created_at");

-- CreateIndex
CREATE INDEX "quotes_status_expires_at_idx" ON "quotes"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_public_reference_key" ON "bookings"("public_reference");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_quote_id_key" ON "bookings"("quote_id");

-- CreateIndex
CREATE INDEX "bookings_user_id_created_at_idx" ON "bookings"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "bookings_booking_status_updated_at_idx" ON "bookings"("booking_status", "updated_at");

-- CreateIndex
CREATE INDEX "bookings_supplier_supplier_reference_idx" ON "bookings"("supplier", "supplier_reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_provider_idempotency_key_key" ON "payment_attempts"("provider_idempotency_key");

-- CreateIndex
CREATE INDEX "payment_attempts_booking_id_created_at_idx" ON "payment_attempts"("booking_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_provider_provider_payment_id_key" ON "payment_attempts"("provider", "provider_payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "refund_attempts_provider_idempotency_key_key" ON "refund_attempts"("provider_idempotency_key");

-- CreateIndex
CREATE INDEX "refund_attempts_payment_attempt_id_created_at_idx" ON "refund_attempts"("payment_attempt_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "refund_attempts_provider_provider_refund_id_key" ON "refund_attempts"("provider", "provider_refund_id");

-- CreateIndex
CREATE INDEX "supplier_attempts_booking_id_created_at_idx" ON "supplier_attempts"("booking_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_attempts_supplier_supplier_reference_key" ON "supplier_attempts"("supplier", "supplier_reference");

-- CreateIndex
CREATE INDEX "booking_documents_booking_id_issued_at_idx" ON "booking_documents"("booking_id", "issued_at");

-- CreateIndex
CREATE INDEX "idempotency_records_status_expires_at_idx" ON "idempotency_records"("status", "expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_records_scope_operation_key_hash_key" ON "idempotency_records"("scope", "operation", "key_hash");

-- CreateIndex
CREATE INDEX "webhook_receipts_processed_at_received_at_idx" ON "webhook_receipts"("processed_at", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "webhook_receipts_provider_provider_event_id_key" ON "webhook_receipts"("provider", "provider_event_id");

-- CreateIndex
CREATE INDEX "outbox_events_status_available_at_idx" ON "outbox_events"("status", "available_at");

-- CreateIndex
CREATE INDEX "outbox_events_aggregate_type_aggregate_id_idx" ON "outbox_events"("aggregate_type", "aggregate_id");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_idempotency_key_key" ON "journal_entries"("idempotency_key");

-- CreateIndex
CREATE INDEX "journal_entries_booking_id_created_at_idx" ON "journal_entries"("booking_id", "created_at");

-- CreateIndex
CREATE INDEX "journal_entries_event_type_external_reference_idx" ON "journal_entries"("event_type", "external_reference");

-- CreateIndex
CREATE INDEX "audit_events_target_type_target_id_created_at_idx" ON "audit_events"("target_type", "target_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_events_correlation_id_idx" ON "audit_events"("correlation_id");

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refund_attempts" ADD CONSTRAINT "refund_attempts_payment_attempt_id_fkey" FOREIGN KEY ("payment_attempt_id") REFERENCES "payment_attempts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_attempts" ADD CONSTRAINT "supplier_attempts_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "booking_documents" ADD CONSTRAINT "booking_documents_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_events" ADD CONSTRAINT "audit_events_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Financial and retry invariants enforced below the application layer.
ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "quotes_nonnegative_parts_check" CHECK (
    "supplier_base_minor" >= 0 AND
    "mandatory_fees_minor" >= 0 AND
    "selected_extras_minor" >= 0 AND
    "platform_fee_minor" >= 0
  ),
  ADD CONSTRAINT "quotes_total_matches_parts_check" CHECK (
    "total_minor" = "supplier_base_minor" + "mandatory_fees_minor" + "selected_extras_minor" + "platform_fee_minor"
  ),
  ADD CONSTRAINT "quotes_valid_time_window_check" CHECK ("expires_at" > "price_checked_at");

ALTER TABLE "bookings"
  ADD CONSTRAINT "bookings_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "bookings_positive_total_check" CHECK ("total_minor" > 0),
  ADD CONSTRAINT "bookings_nonnegative_version_check" CHECK ("version" >= 0);

ALTER TABLE "payment_attempts"
  ADD CONSTRAINT "payment_attempts_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "payment_attempts_positive_amount_check" CHECK ("amount_minor" > 0);

ALTER TABLE "refund_attempts"
  ADD CONSTRAINT "refund_attempts_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "refund_attempts_positive_amount_check" CHECK ("amount_minor" > 0);

ALTER TABLE "booking_documents"
  ADD CONSTRAINT "booking_documents_checksum_format_check" CHECK ("checksum_sha256" ~ '^[a-f0-9]{64}$');

ALTER TABLE "idempotency_records"
  ADD CONSTRAINT "idempotency_key_hash_format_check" CHECK ("key_hash" ~ '^[a-f0-9]{64}$'),
  ADD CONSTRAINT "idempotency_request_hash_format_check" CHECK ("request_hash" ~ '^[a-f0-9]{64}$'),
  ADD CONSTRAINT "idempotency_completion_shape_check" CHECK (
    ("status" = 'COMPLETED' AND "response_code" BETWEEN 200 AND 599 AND "response_body" IS NOT NULL AND "completed_at" IS NOT NULL)
    OR
    ("status" <> 'COMPLETED' AND "response_code" IS NULL AND "response_body" IS NULL AND "completed_at" IS NULL)
  );

ALTER TABLE "webhook_receipts"
  ADD CONSTRAINT "webhook_payload_hash_format_check" CHECK ("payload_hash" ~ '^[a-f0-9]{64}$');

ALTER TABLE "outbox_events"
  ADD CONSTRAINT "outbox_nonnegative_attempt_count_check" CHECK ("attempt_count" >= 0),
  ADD CONSTRAINT "outbox_published_timestamp_check" CHECK (("status" = 'PUBLISHED') = ("published_at" IS NOT NULL));

ALTER TABLE "journal_entries"
  ADD CONSTRAINT "journal_currency_format_check" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "journal_positive_amount_check" CHECK ("amount_minor" > 0),
  ADD CONSTRAINT "journal_distinct_accounts_check" CHECK ("debit_account_code" <> "credit_account_code");
