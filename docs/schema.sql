-- ============================================================================
-- Synapse Mobility Platform — PostgreSQL 17 Production DDL Schema
-- Compatible with PostgreSQL and importable to https://dbdiagram.io
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- ENUMS
-- ============================================================================

DO $$ BEGIN
    CREATE TYPE user_role AS ENUM ('RIDER', 'DRIVER', 'FLEET_PARTNER', 'ADMIN', 'SUPER_ADMIN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE user_status AS ENUM ('ACTIVE', 'SUSPENDED', 'PENDING_VERIFICATION', 'DEACTIVATED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE driver_verification_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE vehicle_tier AS ENUM ('uberx', 'comfort', 'black', 'xl', 'green');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE vehicle_status AS ENUM ('ACTIVE', 'MAINTENANCE', 'INACTIVE', 'DECOMMISSIONED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE vehicle_doc_type AS ENUM ('INSURANCE', 'REGISTRATION', 'INSPECTION', 'COMMERCIAL_PERMIT');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE doc_status AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE ride_status AS ENUM (
        'REQUESTED',
        'MATCHING',
        'DRIVER_ASSIGNED',
        'DRIVER_ARRIVED',
        'IN_TRANSIT',
        'COMPLETED',
        'CANCELED'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE dispatch_outcome AS ENUM (
        'OFFERED',
        'ACCEPTED',
        'DECLINED',
        'TIMED_OUT',
        'CANCELED_BEFORE_ACCEPT'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE cancellation_actor AS ENUM ('RIDER', 'DRIVER', 'SYSTEM', 'ADMIN');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE cancellation_reason_code AS ENUM (
        'RIDER_CHANGED_MIND',
        'DRIVER_DELAYED',
        'ACCIDENTAL_REQUEST',
        'FARE_TOO_HIGH',
        'DRIVER_ASKED_TO_CANCEL',
        'RIDER_NO_SHOW',
        'RIDER_UNREACHABLE',
        'TOO_MANY_PASSENGERS',
        'UNACCOMPANIED_MINOR',
        'SUSPICIOUS_BEHAVIOR',
        'WRONG_PICKUP_LOCATION',
        'VEHICLE_BREAKDOWN',
        'NO_DRIVERS_AVAILABLE',
        'PAYMENT_AUTH_FAILED',
        'TIMEOUT_EXCEEDED',
        'ADMIN_INTERVENTION'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE payment_method_type AS ENUM ('CARD', 'DIGITAL_WALLET', 'CASH');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE payment_status AS ENUM (
        'PENDING',
        'AUTHORIZED',
        'CAPTURED',
        'FAILED',
        'REFUNDED',
        'VOIDED'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE transaction_type AS ENUM (
        'RIDE_CHARGE',
        'CANCELLATION_FEE',
        'DRIVER_TIP',
        'REFUND',
        'AUTHORIZATION_HOLD',
        'TOLL_ADJUSTMENT'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE wallet_entry_type AS ENUM ('CREDIT', 'DEBIT', 'HOLD', 'RELEASE');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE wallet_ref_type AS ENUM (
        'RIDE_FARE',
        'CANCELLATION_FEE',
        'DRIVER_PAYOUT',
        'PROMO_CREDIT',
        'ADJUSTMENT'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE payout_status AS ENUM ('SCHEDULED', 'PROCESSING', 'COMPLETED', 'FAILED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE dispute_category AS ENUM (
        'FARE_DISPUTE',
        'DRIVER_CONDUCT',
        'RIDER_CONDUCT',
        'LOST_ITEM',
        'ROUTE_DETOUR',
        'VEHICLE_CONDITION',
        'SAFETY_INCIDENT'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE dispute_status AS ENUM ('OPEN', 'UNDER_REVIEW', 'RESOLVED', 'REJECTED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
    CREATE TYPE admin_action_type AS ENUM (
        'DRIVER_APPROVED',
        'DRIVER_SUSPENDED',
        'VEHICLE_APPROVED',
        'SURGE_OVERRIDE',
        'FARE_REFUNDED',
        'DISPUTE_SETTLED',
        'SYSTEM_CONFIG_CHANGED'
    );
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

-- ============================================================================
-- 1. IDENTITY & USER PROFILES
-- ============================================================================

CREATE TABLE IF NOT EXISTS "users" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL UNIQUE,
    "phone" VARCHAR(32) UNIQUE,
    "full_name" VARCHAR(128) NOT NULL,
    "role" user_role NOT NULL DEFAULT 'RIDER',
    "status" user_status NOT NULL DEFAULT 'ACTIVE',
    "avatar_url" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_users_role" ON "users"("role");
CREATE INDEX IF NOT EXISTS "idx_users_status" ON "users"("status");

CREATE TABLE IF NOT EXISTS "rider_profiles" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
    "default_payment_method_id" UUID,
    "home_address" VARCHAR(255),
    "home_lat" DOUBLE PRECISION,
    "home_lng" DOUBLE PRECISION,
    "work_address" VARCHAR(255),
    "work_lat" DOUBLE PRECISION,
    "work_lng" DOUBLE PRECISION,
    "preferred_tier" vehicle_tier DEFAULT 'uberx',
    "total_trips_taken" INT NOT NULL DEFAULT 0,
    "rating_average" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "service_providers" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "owner_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
    "company_name" VARCHAR(128) NOT NULL,
    "tax_id" VARCHAR(64) NOT NULL UNIQUE,
    "contact_email" VARCHAR(254) NOT NULL,
    "contact_phone" VARCHAR(32) NOT NULL,
    "business_address" TEXT NOT NULL,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "commission_percentage" DOUBLE PRECISION NOT NULL DEFAULT 20.0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "driver_profiles" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
    "service_provider_id" UUID REFERENCES "service_providers"("id") ON DELETE SET NULL,
    "license_number" VARCHAR(64) NOT NULL UNIQUE,
    "license_expires_at" DATE NOT NULL,
    "verification_status" driver_verification_status NOT NULL DEFAULT 'PENDING',
    "is_online" BOOLEAN NOT NULL DEFAULT false,
    "is_busy" BOOLEAN NOT NULL DEFAULT false,
    "current_tier" vehicle_tier DEFAULT 'uberx',
    "rating_average" DOUBLE PRECISION NOT NULL DEFAULT 5.0,
    "total_trips_completed" INT NOT NULL DEFAULT 0,
    "acceptance_rate" DOUBLE PRECISION NOT NULL DEFAULT 100.0,
    "cancellation_rate" DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    "last_online_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_driver_profiles_status" ON "driver_profiles"("verification_status");
CREATE INDEX IF NOT EXISTS "idx_driver_profiles_online_busy" ON "driver_profiles"("is_online", "is_busy");

CREATE TABLE IF NOT EXISTS "super_admins" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "email" VARCHAR(254) NOT NULL UNIQUE,
    "password_hash" VARCHAR(255) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "super_admin_sessions" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "super_admin_id" UUID NOT NULL REFERENCES "super_admins"("id") ON DELETE CASCADE,
    "user_agent" VARCHAR(512),
    "ip_address" INET,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_used_at" TIMESTAMPTZ(6)
);

CREATE INDEX IF NOT EXISTS "idx_super_admin_sessions_admin_revoked" ON "super_admin_sessions"("super_admin_id", "revoked_at");
CREATE INDEX IF NOT EXISTS "idx_super_admin_sessions_expires" ON "super_admin_sessions"("expires_at");

CREATE TABLE IF NOT EXISTS "super_admin_refresh_tokens" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "session_id" UUID NOT NULL REFERENCES "super_admin_sessions"("id") ON DELETE CASCADE,
    "token_hash" VARCHAR(64) NOT NULL UNIQUE,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_token_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_super_admin_refresh_tokens_session" ON "super_admin_refresh_tokens"("session_id", "revoked_at");

CREATE TABLE IF NOT EXISTS "admin_audit_logs" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "super_admin_id" UUID NOT NULL REFERENCES "super_admins"("id") ON DELETE RESTRICT,
    "action_type" admin_action_type NOT NULL,
    "target_entity" VARCHAR(64) NOT NULL,
    "target_entity_id" UUID NOT NULL,
    "change_summary_json" TEXT NOT NULL,
    "ip_address" INET,
    "performed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_admin_audit_logs_target" ON "admin_audit_logs"("target_entity", "target_entity_id");
CREATE INDEX IF NOT EXISTS "idx_admin_audit_logs_performed_at" ON "admin_audit_logs"("performed_at");

-- ============================================================================
-- 2. FLEET & VEHICLE MANAGEMENT
-- ============================================================================

CREATE TABLE IF NOT EXISTS "vehicles" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "service_provider_id" UUID REFERENCES "service_providers"("id") ON DELETE SET NULL,
    "current_driver_id" UUID REFERENCES "driver_profiles"("id") ON DELETE SET NULL,
    "make" VARCHAR(64) NOT NULL,
    "model" VARCHAR(64) NOT NULL,
    "year" INT NOT NULL,
    "color" VARCHAR(32) NOT NULL,
    "license_plate" VARCHAR(32) NOT NULL UNIQUE,
    "vin" VARCHAR(64) NOT NULL UNIQUE,
    "tier" vehicle_tier NOT NULL DEFAULT 'uberx',
    "seating_capacity" INT NOT NULL DEFAULT 4,
    "status" vehicle_status NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_vehicles_tier" ON "vehicles"("tier");
CREATE INDEX IF NOT EXISTS "idx_vehicles_status" ON "vehicles"("status");
CREATE INDEX IF NOT EXISTS "idx_vehicles_provider" ON "vehicles"("service_provider_id");

CREATE TABLE IF NOT EXISTS "vehicle_documents" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "vehicle_id" UUID NOT NULL REFERENCES "vehicles"("id") ON DELETE CASCADE,
    "document_type" vehicle_doc_type NOT NULL,
    "file_url" TEXT NOT NULL,
    "expires_at" DATE NOT NULL,
    "verification_status" doc_status NOT NULL DEFAULT 'PENDING',
    "verified_by_admin_id" UUID REFERENCES "super_admins"("id") ON DELETE SET NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_vehicle_docs_vehicle_type" ON "vehicle_documents"("vehicle_id", "document_type");

CREATE TABLE IF NOT EXISTS "driver_vehicle_assignments" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "driver_id" UUID NOT NULL REFERENCES "driver_profiles"("id") ON DELETE CASCADE,
    "vehicle_id" UUID NOT NULL REFERENCES "vehicles"("id") ON DELETE CASCADE,
    "shift_started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "shift_ended_at" TIMESTAMPTZ(6),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "starting_mileage" DOUBLE PRECISION,
    "ending_mileage" DOUBLE PRECISION
);

CREATE INDEX IF NOT EXISTS "idx_driver_vehicle_assignments_active" ON "driver_vehicle_assignments"("driver_id", "is_active");

-- ============================================================================
-- 3. RIDES & DISPATCH ENGINE
-- ============================================================================

CREATE TABLE IF NOT EXISTS "rides" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "rider_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
    "driver_id" UUID REFERENCES "driver_profiles"("id") ON DELETE SET NULL,
    "vehicle_id" UUID REFERENCES "vehicles"("id") ON DELETE SET NULL,
    "status" ride_status NOT NULL DEFAULT 'REQUESTED',
    "vehicle_tier" vehicle_tier NOT NULL DEFAULT 'uberx',

    "pickup_lat" DOUBLE PRECISION NOT NULL,
    "pickup_lng" DOUBLE PRECISION NOT NULL,
    "pickup_address" VARCHAR(255) NOT NULL,

    "dropoff_lat" DOUBLE PRECISION NOT NULL,
    "dropoff_lng" DOUBLE PRECISION NOT NULL,
    "dropoff_address" VARCHAR(255) NOT NULL,

    "actual_pickup_lat" DOUBLE PRECISION,
    "actual_pickup_lng" DOUBLE PRECISION,
    "actual_dropoff_lat" DOUBLE PRECISION,
    "actual_dropoff_lng" DOUBLE PRECISION,

    "estimated_distance_km" DOUBLE PRECISION NOT NULL,
    "actual_distance_km" DOUBLE PRECISION,
    "estimated_duration_sec" INT NOT NULL,
    "actual_duration_sec" INT,

    "estimated_fare" DECIMAL(10, 2) NOT NULL,
    "final_fare" DECIMAL(10, 2),
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "surge_multiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,

    "requested_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "matched_at" TIMESTAMPTZ(6),
    "driver_arrived_at" TIMESTAMPTZ(6),
    "started_at" TIMESTAMPTZ(6),
    "completed_at" TIMESTAMPTZ(6),
    "canceled_at" TIMESTAMPTZ(6)
);

CREATE INDEX IF NOT EXISTS "idx_rides_rider_status" ON "rides"("rider_id", "status");
CREATE INDEX IF NOT EXISTS "idx_rides_driver_status" ON "rides"("driver_id", "status");
CREATE INDEX IF NOT EXISTS "idx_rides_status_requested" ON "rides"("status", "requested_at");

CREATE TABLE IF NOT EXISTS "dispatch_attempts" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL REFERENCES "rides"("id") ON DELETE CASCADE,
    "driver_id" UUID NOT NULL REFERENCES "driver_profiles"("id") ON DELETE CASCADE,
    "attempt_number" INT NOT NULL DEFAULT 1,
    "driver_lat_at_offer" DOUBLE PRECISION NOT NULL,
    "driver_lng_at_offer" DOUBLE PRECISION NOT NULL,
    "distance_to_pickup_km" DOUBLE PRECISION NOT NULL,
    "eta_minutes" INT NOT NULL,
    "outcome" dispatch_outcome NOT NULL DEFAULT 'OFFERED',
    "offered_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(6)
);

CREATE INDEX IF NOT EXISTS "idx_dispatch_attempts_ride" ON "dispatch_attempts"("ride_id", "outcome");

CREATE TABLE IF NOT EXISTS "ride_status_history" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL REFERENCES "rides"("id") ON DELETE CASCADE,
    "status" ride_status NOT NULL,
    "triggered_by" cancellation_actor NOT NULL,
    "actor_user_id" UUID REFERENCES "users"("id") ON DELETE SET NULL,
    "notes" TEXT,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_ride_status_history_ride" ON "ride_status_history"("ride_id", "recorded_at");

CREATE TABLE IF NOT EXISTS "ride_cancellations" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL UNIQUE REFERENCES "rides"("id") ON DELETE CASCADE,
    "canceled_by" cancellation_actor NOT NULL,
    "cancellation_reason_code" cancellation_reason_code NOT NULL,
    "custom_explanation" TEXT,
    "cancellation_fee_charged" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "driver_compensation_payout" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "fee_waived" BOOLEAN NOT NULL DEFAULT false,
    "waiver_reason" TEXT,
    "waived_by_admin_id" UUID REFERENCES "super_admins"("id") ON DELETE SET NULL,
    "canceled_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_ride_cancellations_reason" ON "ride_cancellations"("cancellation_reason_code");
CREATE INDEX IF NOT EXISTS "idx_ride_cancellations_actor" ON "ride_cancellations"("canceled_by");

-- ============================================================================
-- 4. BILLING, PAYMENTS & WALLETS
-- ============================================================================

CREATE TABLE IF NOT EXISTS "payment_methods" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "provider" VARCHAR(32) NOT NULL DEFAULT 'STRIPE',
    "provider_method_token" VARCHAR(128) NOT NULL UNIQUE,
    "type" payment_method_type NOT NULL DEFAULT 'CARD',
    "brand" VARCHAR(32),
    "last_four" VARCHAR(4),
    "expiry_month" INT,
    "expiry_year" INT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_payment_methods_user" ON "payment_methods"("user_id");

CREATE TABLE IF NOT EXISTS "fare_breakdowns" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL UNIQUE REFERENCES "rides"("id") ON DELETE CASCADE,
    "base_fare" DECIMAL(10, 2) NOT NULL,
    "distance_fare" DECIMAL(10, 2) NOT NULL,
    "duration_fare" DECIMAL(10, 2) NOT NULL,
    "surge_multiplier" DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    "surge_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "toll_fees" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "airport_fees" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "discount_amount" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "cancellation_fee" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "platform_service_fee" DECIMAL(10, 2) NOT NULL,
    "driver_earnings_net" DECIMAL(10, 2) NOT NULL,
    "total_charged_to_rider" DECIMAL(10, 2) NOT NULL,
    "calculated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "payment_transactions" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL REFERENCES "rides"("id") ON DELETE CASCADE,
    "payment_method_id" UUID REFERENCES "payment_methods"("id") ON DELETE SET NULL,
    "payer_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
    "transaction_type" transaction_type NOT NULL,
    "amount" DECIMAL(10, 2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" payment_status NOT NULL DEFAULT 'PENDING',
    "gateway_charge_id" VARCHAR(128) UNIQUE,
    "gateway_error_code" VARCHAR(64),
    "processed_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_payment_transactions_ride" ON "payment_transactions"("ride_id");
CREATE INDEX IF NOT EXISTS "idx_payment_transactions_status" ON "payment_transactions"("status");

CREATE TABLE IF NOT EXISTS "wallets" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL UNIQUE REFERENCES "users"("id") ON DELETE CASCADE,
    "balance" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "held_balance" DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "wallet_transactions" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "wallet_id" UUID NOT NULL REFERENCES "wallets"("id") ON DELETE CASCADE,
    "amount" DECIMAL(10, 2) NOT NULL,
    "entry_type" wallet_entry_type NOT NULL,
    "reference_type" wallet_ref_type NOT NULL,
    "reference_id" UUID NOT NULL,
    "balance_after" DECIMAL(10, 2) NOT NULL,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_wallet_transactions_ref" ON "wallet_transactions"("reference_type", "reference_id");

CREATE TABLE IF NOT EXISTS "driver_payouts" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "driver_id" UUID NOT NULL REFERENCES "driver_profiles"("id") ON DELETE RESTRICT,
    "service_provider_id" UUID REFERENCES "service_providers"("id") ON DELETE SET NULL,
    "amount" DECIMAL(10, 2) NOT NULL,
    "currency" VARCHAR(3) NOT NULL DEFAULT 'USD',
    "status" payout_status NOT NULL DEFAULT 'SCHEDULED',
    "destination_account_id" VARCHAR(128) NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "paid_at" TIMESTAMPTZ(6)
);

CREATE INDEX IF NOT EXISTS "idx_driver_payouts_driver" ON "driver_payouts"("driver_id", "status");

-- ============================================================================
-- 5. RATINGS & DISPUTE RESOLUTION
-- ============================================================================

CREATE TABLE IF NOT EXISTS "reviews_and_ratings" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL REFERENCES "rides"("id") ON DELETE CASCADE,
    "author_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "recipient_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "rating_stars" INT NOT NULL CHECK ("rating_stars" >= 1 AND "rating_stars" <= 5),
    "feedback_tags" TEXT,
    "comment_text" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_reviews_ride" ON "reviews_and_ratings"("ride_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_author" ON "reviews_and_ratings"("author_user_id");
CREATE INDEX IF NOT EXISTS "idx_reviews_recipient" ON "reviews_and_ratings"("recipient_user_id");

CREATE TABLE IF NOT EXISTS "support_disputes" (
    "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    "ride_id" UUID NOT NULL REFERENCES "rides"("id") ON DELETE CASCADE,
    "reporter_user_id" UUID NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
    "assigned_admin_id" UUID REFERENCES "super_admins"("id") ON DELETE SET NULL,
    "category" dispute_category NOT NULL,
    "status" dispute_status NOT NULL DEFAULT 'OPEN',
    "report_details" TEXT NOT NULL,
    "adjustment_refund_amount" DECIMAL(10, 2) DEFAULT 0.00,
    "resolution_notes" TEXT,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS "idx_support_disputes_status" ON "support_disputes"("status");
CREATE INDEX IF NOT EXISTS "idx_support_disputes_reporter" ON "support_disputes"("reporter_user_id");

