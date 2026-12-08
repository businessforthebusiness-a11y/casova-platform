-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'PARTNER', 'ADMIN');
CREATE TYPE "StayType" AS ENUM ('SHORT_STAY', 'STUDENT_HOUSING', 'LONG_TERM');
CREATE TYPE "InquiryStatus" AS ENUM ('SUBMITTED', 'OWNER_REVIEWING', 'APPROVED', 'DECLINED', 'WITHDRAWN');
CREATE TYPE "TicketSupportStatus" AS ENUM ('OPEN', 'IN_PROGRESS', 'RESOLVED');

-- AlterTable users
ALTER TABLE "users"
  ADD COLUMN "display_name" VARCHAR(120),
  ADD COLUMN "phone" VARCHAR(40),
  ADD COLUMN "home_market" VARCHAR(2) NOT NULL DEFAULT 'IT',
  ADD COLUMN "preferred_currency" CHAR(3) NOT NULL DEFAULT 'EUR',
  ADD COLUMN "fcm_token" VARCHAR(512),
  ADD COLUMN "role" "UserRole" NOT NULL DEFAULT 'USER';

-- AlterTable bookings
ALTER TABLE "bookings"
  ADD COLUMN "travellers_summary" JSONB;

-- CreateTable relocation_plans
CREATE TABLE "relocation_plans" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "market" VARCHAR(2) NOT NULL,
  "city" VARCHAR(80) NOT NULL,
  "university_id" VARCHAR(120),
  "university_name" VARCHAR(200),
  "arrival_date" DATE,
  "monthly_budget_minor" BIGINT,
  "currency" CHAR(3) NOT NULL DEFAULT 'EUR',
  "checklist_json" JSONB NOT NULL DEFAULT '[]',
  "notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "relocation_plans_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "relocation_plans_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "relocation_plans_user_id_key" ON "relocation_plans"("user_id");

-- CreateTable partner_listings
CREATE TABLE "partner_listings" (
  "id" UUID NOT NULL,
  "partner_user_id" UUID NOT NULL,
  "market" VARCHAR(2) NOT NULL,
  "city" VARCHAR(80) NOT NULL,
  "stay_type" "StayType" NOT NULL,
  "title" VARCHAR(180) NOT NULL,
  "property_type" VARCHAR(60) NOT NULL,
  "area" VARCHAR(120),
  "address" VARCHAR(240),
  "lat" DOUBLE PRECISION,
  "lon" DOUBLE PRECISION,
  "currency" CHAR(3) NOT NULL,
  "nightly_rate_minor" BIGINT,
  "monthly_rent_minor" BIGINT,
  "deposit_minor" BIGINT NOT NULL DEFAULT 0,
  "mandatory_fees_minor" BIGINT NOT NULL DEFAULT 0,
  "bills_included" BOOLEAN NOT NULL DEFAULT false,
  "cancellable" BOOLEAN NOT NULL DEFAULT true,
  "cancellation_policy" VARCHAR(300),
  "instant_book" BOOLEAN NOT NULL DEFAULT false,
  "verified_at" TIMESTAMPTZ(6),
  "active" BOOLEAN NOT NULL DEFAULT true,
  "amenities_json" JSONB NOT NULL DEFAULT '[]',
  "photos_json" JSONB NOT NULL DEFAULT '[]',
  "description" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "partner_listings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "partner_listings_partner_user_id_fkey" FOREIGN KEY ("partner_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "partner_listings_market_city_stay_type_active_idx" ON "partner_listings"("market", "city", "stay_type", "active");

-- CreateTable housing_inquiries
CREATE TABLE "housing_inquiries" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "listing_id" UUID,
  "offer_id" VARCHAR(255) NOT NULL,
  "supplier" VARCHAR(80) NOT NULL,
  "property_name" VARCHAR(200) NOT NULL,
  "city" VARCHAR(80) NOT NULL,
  "check_in" VARCHAR(10) NOT NULL,
  "check_out" VARCHAR(10) NOT NULL,
  "guests" INTEGER NOT NULL DEFAULT 1,
  "currency" CHAR(3) NOT NULL,
  "estimated_total_minor" BIGINT NOT NULL,
  "status" "InquiryStatus" NOT NULL DEFAULT 'SUBMITTED',
  "message" TEXT,
  "move_in_notes" TEXT,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "housing_inquiries_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "housing_inquiries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "housing_inquiries_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "partner_listings"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX "housing_inquiries_user_id_created_at_idx" ON "housing_inquiries"("user_id", "created_at");

-- CreateTable roommate_profiles
CREATE TABLE "roommate_profiles" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "display_alias" VARCHAR(80) NOT NULL,
  "market" VARCHAR(2) NOT NULL,
  "city" VARCHAR(80) NOT NULL,
  "university_name" VARCHAR(200),
  "monthly_budget_minor" BIGINT NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "move_in_month" VARCHAR(7) NOT NULL,
  "quiet_hours" VARCHAR(32) NOT NULL DEFAULT 'BALANCED',
  "cleanliness_level" INTEGER NOT NULL DEFAULT 4,
  "smoking_allowed" BOOLEAN NOT NULL DEFAULT false,
  "pets_allowed" BOOLEAN NOT NULL DEFAULT false,
  "bio" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "roommate_profiles_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "roommate_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "roommate_profiles_user_id_key" ON "roommate_profiles"("user_id");
CREATE INDEX "roommate_profiles_market_city_active_idx" ON "roommate_profiles"("market", "city", "active");

-- CreateTable roommate_intro_requests
CREATE TABLE "roommate_intro_requests" (
  "id" UUID NOT NULL,
  "sender_id" UUID NOT NULL,
  "receiver_id" UUID NOT NULL,
  "message" TEXT NOT NULL,
  "status" VARCHAR(24) NOT NULL DEFAULT 'PENDING',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "roommate_intro_requests_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "roommate_intro_requests_sender_id_fkey" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "roommate_intro_requests_receiver_id_fkey" FOREIGN KEY ("receiver_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "roommate_intro_requests_sender_id_receiver_id_key" ON "roommate_intro_requests"("sender_id", "receiver_id");

-- CreateTable favorite_offers
CREATE TABLE "favorite_offers" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "offer_id" VARCHAR(255) NOT NULL,
  "supplier" VARCHAR(80) NOT NULL,
  "title" VARCHAR(200) NOT NULL,
  "city" VARCHAR(80),
  "currency" CHAR(3) NOT NULL,
  "total_minor" BIGINT NOT NULL,
  "note" TEXT,
  "snapshot_json" JSONB NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "favorite_offers_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "favorite_offers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "favorite_offers_user_id_offer_id_key" ON "favorite_offers"("user_id", "offer_id");
CREATE INDEX "favorite_offers_user_id_created_at_idx" ON "favorite_offers"("user_id", "created_at");

-- CreateTable price_alerts
CREATE TABLE "price_alerts" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "kind" VARCHAR(20) NOT NULL,
  "market" VARCHAR(2) NOT NULL,
  "origin" VARCHAR(8),
  "destination" VARCHAR(8),
  "city" VARCHAR(80),
  "departure_date" VARCHAR(10),
  "target_max_minor" BIGINT NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "last_checked_minor" BIGINT,
  "last_checked_at" TIMESTAMPTZ(6),
  "triggered" BOOLEAN NOT NULL DEFAULT false,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "price_alerts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "price_alerts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "price_alerts_user_id_active_idx" ON "price_alerts"("user_id", "active");

-- CreateTable arrival_service_orders
CREATE TABLE "arrival_service_orders" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "booking_reference" VARCHAR(32) NOT NULL,
  "service_code" VARCHAR(48) NOT NULL,
  "market" VARCHAR(2) NOT NULL,
  "city" VARCHAR(80) NOT NULL,
  "scheduled_date" VARCHAR(10) NOT NULL,
  "currency" CHAR(3) NOT NULL,
  "total_minor" BIGINT NOT NULL,
  "status" VARCHAR(32) NOT NULL DEFAULT 'REQUESTED',
  "details_json" JSONB NOT NULL DEFAULT '{}',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "arrival_service_orders_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "arrival_service_orders_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "arrival_service_orders_booking_reference_key" ON "arrival_service_orders"("booking_reference");
CREATE INDEX "arrival_service_orders_user_id_created_at_idx" ON "arrival_service_orders"("user_id", "created_at");

-- CreateTable support_tickets
CREATE TABLE "support_tickets" (
  "id" UUID NOT NULL,
  "user_id" UUID NOT NULL,
  "booking_reference" VARCHAR(32),
  "subject" VARCHAR(200) NOT NULL,
  "market" VARCHAR(2) NOT NULL,
  "status" "TicketSupportStatus" NOT NULL DEFAULT 'OPEN',
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  CONSTRAINT "support_tickets_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_tickets_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "support_tickets_user_id_created_at_idx" ON "support_tickets"("user_id", "created_at");

-- CreateTable support_messages
CREATE TABLE "support_messages" (
  "id" UUID NOT NULL,
  "ticket_id" UUID NOT NULL,
  "sender_role" VARCHAR(16) NOT NULL,
  "body" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "support_messages_ticket_id_fkey" FOREIGN KEY ("ticket_id") REFERENCES "support_tickets"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "support_messages_ticket_id_created_at_idx" ON "support_messages"("ticket_id", "created_at");
