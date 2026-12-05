# Synapse Mobility Platform — Entity Relationship Diagram & Domain Data Model

## 1. High-Level Architectural Domain Overview

The Synapse database model supports a multi-sided mobility marketplace spanning four core user surfaces:
1. **Riders**: Demand generation, vehicle tier selection, payment authorization, live ride tracking, ratings, and cancellations.
2. **Drivers**: Telemetry broadcasting, trip offer acceptance, HUD navigation, shift management, earnings, and no-show reporting.
3. **Service Providers (Fleet Partners)**: Commercial fleet vehicle management, driver assignments, and fleet utilization tracking.
4. **Admins & Operators**: Driver compliance verification, dispute arbitration, surge control, live trip interventions, and audit logging.

```mermaid
erDiagram
    %% ==========================================
    %% IDENTITY & ACTORS
    %% ==========================================
    USERS ||--o| RIDER_PROFILES : "has profile"
    USERS ||--o| DRIVER_PROFILES : "has profile"
    USERS ||--o| SERVICE_PROVIDERS : "owns/operates"
    USERS ||--o{ PAYMENT_METHODS : "saves"
    USERS ||--o| WALLETS : "owns"
    SUPER_ADMINS ||--o{ SUPER_ADMIN_SESSIONS : "authenticates"
    SUPER_ADMINS ||--o{ ADMIN_AUDIT_LOGS : "performs"

    %% ==========================================
    %% FLEET & VEHICLES
    %% ==========================================
    SERVICE_PROVIDERS ||--o{ VEHICLES : "manages"
    VEHICLES ||--o{ VEHICLE_DOCUMENTS : "has"
    VEHICLES ||--o{ DRIVER_VEHICLE_ASSIGNMENTS : "assigned to"
    DRIVER_PROFILES ||--o{ DRIVER_VEHICLE_ASSIGNMENTS : "operates"

    %% ==========================================
    %% RIDES & DISPATCH
    %% ==========================================
    USERS ||--o{ RIDES : "requests as rider"
    DRIVER_PROFILES ||--o{ RIDES : "executes as driver"
    VEHICLES ||--o{ RIDES : "used for"
    RIDES ||--o{ DISPATCH_ATTEMPTS : "matches via"
    RIDES ||--o{ RIDE_STATUS_HISTORY : "tracks timeline"
    RIDES ||--o| RIDE_CANCELLATIONS : "may terminate via"

    %% ==========================================
    %% FINANCIALS & PAYMENTS
    %% ==========================================
    RIDES ||--o| FARE_BREAKDOWNS : "bills"
    RIDES ||--o{ PAYMENT_TRANSACTIONS : "settles"
    PAYMENT_METHODS ||--o{ PAYMENT_TRANSACTIONS : "charged through"
    WALLETS ||--o{ WALLET_TRANSACTIONS : "records ledger"
    DRIVER_PROFILES ||--o{ DRIVER_PAYOUTS : "receives"
    SERVICE_PROVIDERS ||--o{ DRIVER_PAYOUTS : "fleet receives"

    %% ==========================================
    %% REVIEWS & DISPUTES
    %% ==========================================
    RIDES ||--o{ REVIEWS_AND_RATINGS : "receives feedback"
    RIDES ||--o{ SUPPORT_DISPUTES : "subject to dispute"
    USERS ||--o{ SUPPORT_DISPUTES : "files"
    SUPER_ADMINS ||--o{ SUPPORT_DISPUTES : "resolves"

    %% ==========================================
    %% ENTITY DEFINITIONS
    %% ==========================================

    USERS {
        uuid id PK
        string email UK
        string phone UK
        string full_name
        string role "RIDER | DRIVER | FLEET_PARTNER | ADMIN"
        string status "ACTIVE | SUSPENDED | PENDING_VERIFICATION"
        string avatar_url
        timestamptz created_at
        timestamptz updated_at
    }

    RIDER_PROFILES {
        uuid id PK
        uuid user_id FK,UK
        uuid default_payment_method_id FK
        string home_address
        string work_address
        string preferred_tier "uberx | comfort | black | xl"
        int total_trips_taken
        float rating_average
        timestamptz created_at
    }

    DRIVER_PROFILES {
        uuid id PK
        uuid user_id FK,UK
        uuid service_provider_id FK "optional fleet link"
        string license_number UK
        date license_expires_at
        string verification_status "PENDING | APPROVED | REJECTED | SUSPENDED"
        boolean is_online
        boolean is_busy
        string current_tier "uberx | comfort | black | xl"
        float rating_average
        int total_trips_completed
        float acceptance_rate
        float cancellation_rate
        timestamptz last_online_at
        timestamptz created_at
    }

    SERVICE_PROVIDERS {
        uuid id PK
        uuid owner_user_id FK
        string company_name
        string tax_id UK
        string contact_email
        string contact_phone
        boolean is_approved
        float commission_percentage
        timestamptz created_at
    }

    VEHICLES {
        uuid id PK
        uuid service_provider_id FK "optional fleet"
        uuid current_driver_id FK "optional assigned driver"
        string make
        string model
        int year
        string color
        string license_plate UK
        string vin UK
        string tier "uberx | comfort | black | xl"
        int seating_capacity
        string status "ACTIVE | MAINTENANCE | INACTIVE"
        timestamptz created_at
    }

    VEHICLE_DOCUMENTS {
        uuid id PK
        uuid vehicle_id FK
        string document_type "INSURANCE | REGISTRATION | INSPECTION | PERMIT"
        string file_url
        date expires_at
        string verification_status "PENDING | APPROVED | REJECTED"
        timestamptz uploaded_at
    }

    DRIVER_VEHICLE_ASSIGNMENTS {
        uuid id PK
        uuid driver_id FK
        uuid vehicle_id FK
        timestamptz shift_started_at
        timestamptz shift_ended_at
        boolean is_active
        float starting_mileage
        float ending_mileage
    }

    RIDES {
        uuid id PK
        uuid rider_id FK
        uuid driver_id FK "nullable until accepted"
        uuid vehicle_id FK "nullable until accepted"
        string status "REQUESTED | MATCHING | DRIVER_ASSIGNED | DRIVER_ARRIVED | IN_TRANSIT | COMPLETED | CANCELED"
        string vehicle_tier "uberx | comfort | black | xl"
        float pickup_lat
        float pickup_lng
        string pickup_address
        float dropoff_lat
        float dropoff_lng
        string dropoff_address
        float actual_pickup_lat
        float actual_pickup_lng
        float actual_dropoff_lat
        float actual_dropoff_lng
        float estimated_distance_km
        float actual_distance_km
        int estimated_duration_sec
        int actual_duration_sec
        decimal estimated_fare
        decimal final_fare
        string currency
        timestamptz requested_at
        timestamptz matched_at
        timestamptz driver_arrived_at
        timestamptz started_at
        timestamptz completed_at
        timestamptz canceled_at
    }

    DISPATCH_ATTEMPTS {
        uuid id PK
        uuid ride_id FK
        uuid driver_id FK
        int attempt_number
        float driver_lat_at_offer
        float driver_lng_at_offer
        float distance_to_pickup_km
        int eta_minutes
        string outcome "OFFERED | ACCEPTED | DECLINED | TIMED_OUT | CANCELED"
        timestamptz offered_at
        timestamptz responded_at
    }

    RIDE_STATUS_HISTORY {
        uuid id PK
        uuid ride_id FK
        string status
        string triggered_by "RIDER | DRIVER | SYSTEM | ADMIN"
        uuid actor_user_id "nullable user who acted"
        string note
        timestamptz recorded_at
    }

    RIDE_CANCELLATIONS {
        uuid id PK
        uuid ride_id FK,UK
        string canceled_by "RIDER | DRIVER | SYSTEM | ADMIN"
        string cancellation_reason_code "RIDER_CHANGED_MIND | DRIVER_DELAYED | RIDER_NO_SHOW | WRONG_LOCATION | TIMEOUT | SAFETY"
        string custom_explanation
        decimal cancellation_fee_charged
        decimal driver_compensation_payout
        boolean fee_waived
        string waiver_reason
        timestamptz canceled_at
    }

    FARE_BREAKDOWNS {
        uuid id PK
        uuid ride_id FK,UK
        decimal base_fare
        decimal distance_fare
        decimal duration_fare
        float surge_multiplier
        decimal surge_amount
        decimal toll_fees
        decimal airport_fees
        decimal discount_amount
        decimal cancellation_fee
        decimal platform_service_fee
        decimal driver_earnings_net
        decimal total_charged_to_rider
        timestamptz calculated_at
    }

    PAYMENT_METHODS {
        uuid id PK
        uuid user_id FK
        string provider "STRIPE | ADYEN | APPLE_PAY | GOOGLE_PAY"
        string provider_method_token UK
        string type "CARD | DIGITAL_WALLET | CASH"
        string brand "VISA | MASTERCARD | AMEX"
        string last_four
        int expiry_month
        int expiry_year
        boolean is_default
        timestamptz created_at
    }

    PAYMENT_TRANSACTIONS {
        uuid id PK
        uuid ride_id FK
        uuid payment_method_id FK
        uuid payer_user_id FK
        string transaction_type "RIDE_CHARGE | CANCELLATION_FEE | TIP | REFUND | AUTHORIZATION_HOLD"
        decimal amount
        string currency
        string status "PENDING | AUTHORIZED | CAPTURED | FAILED | REFUNDED"
        string gateway_charge_id UK
        string gateway_error_code
        timestamptz processed_at
    }

    WALLETS {
        uuid id PK
        uuid user_id FK,UK
        decimal balance
        decimal held_balance
        string currency
        timestamptz updated_at
    }

    WALLET_TRANSACTIONS {
        uuid id PK
        uuid wallet_id FK
        decimal amount
        string entry_type "CREDIT | DEBIT | HOLD | RELEASE"
        string reference_type "RIDE_FARE | CANCELLATION_FEE | CASH_OUT | PROMO"
        uuid reference_id
        decimal balance_after
        timestamptz recorded_at
    }

    DRIVER_PAYOUTS {
        uuid id PK
        uuid driver_id FK
        uuid service_provider_id FK "nullable fleet"
        decimal amount
        string currency
        string status "SCHEDULED | PROCESSING | COMPLETED | FAILED"
        string destination_account_id
        timestamptz period_start
        timestamptz period_end
        timestamptz paid_at
    }

    REVIEWS_AND_RATINGS {
        uuid id PK
        uuid ride_id FK
        uuid author_user_id FK
        uuid recipient_user_id FK
        int rating_stars "1 to 5"
        string feedback_tags
        string comment_text
        timestamptz created_at
    }

    SUPPORT_DISPUTES {
        uuid id PK
        uuid ride_id FK
        uuid reporter_user_id FK
        uuid assigned_admin_id FK
        string category "FARE_DISPUTE | DRIVER_CONDUCT | RIDER_CONDUCT | LOST_ITEM | ROUTE_DETOUR | SAFETY"
        string status "OPEN | UNDER_REVIEW | RESOLVED | REJECTED"
        string report_details
        decimal adjustment_refund_amount
        string resolution_notes
        timestamptz resolved_at
        timestamptz created_at
    }

    SUPER_ADMINS {
        uuid id PK
        string email UK
        string password_hash
        boolean is_active
        timestamptz last_login_at
        timestamptz created_at
    }

    SUPER_ADMIN_SESSIONS {
        uuid id PK
        uuid super_admin_id FK
        string user_agent
        string ip_address
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }

    ADMIN_AUDIT_LOGS {
        uuid id PK
        uuid super_admin_id FK
        string action_type "DRIVER_APPROVED | DRIVER_SUSPENDED | SURGE_OVERRIDE | FARE_REFUNDED | SETTINGS_CHANGED"
        string target_entity "DriverProfile | Ride | User"
        uuid target_entity_id
        string change_summary_json
        timestamptz performed_at
    }
```

---

## 2. Ride Lifecycle State Machine (Including Cancellations)

The `Ride` entity moves strictly through governed state transitions. Cancellations may be initiated by the **Rider**, the **Driver**, the **System**, or an **Admin**, each executing different financial penalty policies:

```mermaid
stateDiagram-v2
    [*] --> REQUESTED: Rider requests vehicle tier
    REQUESTED --> MATCHING: Payment method pre-authorized & surge computed

    MATCHING --> DRIVER_ASSIGNED: Candidate driver accepts offer
    MATCHING --> CANCELED: Rider cancels before driver match (Zero Fee)
    MATCHING --> CANCELED: System timeout (No nearby drivers found)

    DRIVER_ASSIGNED --> DRIVER_ARRIVED: Driver GPS enters 50m pickup geofence
    DRIVER_ASSIGNED --> CANCELED: Rider cancels <= 2 min (Grace Period: Free)
    DRIVER_ASSIGNED --> CANCELED: Rider cancels > 2 min ($5 Cancellation Fee Charged)
    DRIVER_ASSIGNED --> CANCELED: Driver cancels (Penalty on driver acceptance rate)

    DRIVER_ARRIVED --> IN_TRANSIT: Driver enters OTP / confirms passenger boarded
    DRIVER_ARRIVED --> CANCELED: Rider No-Show after 5 min wait (Driver compensated $5)
    DRIVER_ARRIVED --> CANCELED: Driver cancels for safety/inappropriate behavior

    IN_TRANSIT --> COMPLETED: Destination reached & trip confirmed
    IN_TRANSIT --> CANCELED: Emergency / Vehicle Breakdown (Prorated distance fare)

    COMPLETED --> [*]: Payment captured & driver rated
    CANCELED --> [*]: Fee settled & hold released/captured
```

---

## 3. Ride Cancellation Scenarios & Penalty Matrix

| Cancellation Trigger | State at Cancellation | Time Window | Fee Charged to Rider | Compensation to Driver | Driver Metric Impact |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Rider** | `MATCHING` | Any | **$0.00** | $0.00 | None |
| **Rider** | `DRIVER_ASSIGNED` | $\le$ 2 mins of dispatch | **$0.00** (Grace Period) | $0.00 | None |
| **Rider** | `DRIVER_ASSIGNED` | $>$ 2 mins of dispatch | **$5.00** Standard Fee | **$4.00** ($1.00 platform cut) | None |
| **Rider** | `DRIVER_ARRIVED` | Before passenger pickup | **$5.00** Standard Fee | **$4.00** ($1.00 platform cut) | None |
| **Driver** (No-Show) | `DRIVER_ARRIVED` | $\ge$ 5 mins of waiting at pin | **$5.00** No-Show Fee | **$4.00** ($1.00 platform cut) | None (Protected) |
| **Driver** (Declines/Cancels) | `DRIVER_ASSIGNED` | Before arrival at pin | **$0.00** | $0.00 | Cancellation Rate $\uparrow$ |
| **Driver** (Safety/Policy) | `DRIVER_ARRIVED` | Unaccompanied minor / baggage | **$0.00** | $0.00 | Manually reviewed |
| **System** (Timeout) | `MATCHING` | Offer broadcast exhausted | **$0.00** | $0.00 | None |
| **Admin Intervention** | Any active state | Dispute arbitration | Custom waiver | Custom refund | Admin audited |

---

## 4. Payment & Fare Settlement Lifecycle

```mermaid
flowchart TD
    A["Rider Confirms Ride (/rider/ride)"] --> B["Pre-Authorize Hold on Card/Wallet<br/>(Estimated Fare: $24.50)"]
    B --> C{"Match Successful?"}
    C -- No --> D["Release Authorization Hold<br/>(Zero Charges)"]
    C -- Yes --> E["Driver Assigned & In-Transit"]
    E --> F{"Trip Outcome?"}
    
    F -- "Completed Normally" --> G["Calculate Exact Metrics:<br/>Base + (Actual KM * Rate) + (Actual Mins * Rate) + Surge"]
    G --> H["Capture Payment on Gateway (Stripe)<br/>Record PAYMENT_TRANSACTIONS"]
    H --> I["Split Funds:<br/>Platform Cut (20%) -> PLATFORM_REVENUE<br/>Driver Net (80%) -> WALLET_TRANSACTIONS"]

    F -- "Rider Late Cancel (>2m)" --> J["Void Estimated Hold & Charge $5.00<br/>Type: CANCELLATION_FEE"]
    J --> K["Credit $4.00 to Driver Wallet<br/>Credit $1.00 to Platform"]

    F -- "Driver No-Show (>5m wait)" --> L["Charge $5.00 Rider No-Show Fee"]
    L --> K

    F -- "Driver Cancelled / System Timeout" --> M["Void Pre-Authorization Hold Immediately"]
```

---

## 5. Storage Tier Separation: Relational SQL vs. Redis Geospatial

High-frequency telemetry (pinged every 3–4 seconds by hundreds or thousands of active mobile devices) must remain completely decoupled from the PostgreSQL database:

| Storage Engine | Layer | Data Handled | Access Pattern & Latency |
| :--- | :--- | :--- | :--- |
| **Redis 7** (In-Memory) | Telemetry & Ephemeral Presence | • Active driver coordinates (`drivers:geo:available`)<br/>• Driver heartbeat metadata with 15s TTL (`driver:heartbeat:{id}`)<br/>• Real-time candidate radius search | `GEOADD` / `GEOSEARCH`<br/>Latency: **< 1ms** |
| **PostgreSQL 17** (Prisma 7) | Relational Core | • Users, Rider/Driver Profiles, Fleets<br/>• Persistent `rides`, `fare_breakdowns`, `ride_cancellations`<br/>• `payment_transactions`, `wallets`, `driver_payouts`<br/>• Compliance documents, ratings, and audit logs | ACID transactions, Foreign Keys, Indexes<br/>Latency: **5–25ms** |

---

## 6. Data Integrity & Indexing Strategy

To guarantee zero latency degradation as trip volume grows into millions of records:

1. **Composite Spatial & State Indexes**:
   - `rides(rider_id, status)`: Accelerates rider active trip & history lookups.
   - `rides(driver_id, status)`: Accelerates driver active cockpit recovery.
   - `rides(status, requested_at)`: Powers the admin live dispatch stream.
2. **Idempotency on Gateway Charges**:
   - `payment_transactions(gateway_charge_id)` has a unique constraint to prevent duplicate credit card charges during network timeouts.
3. **Audit History Immutability**:
   - `ride_status_history` and `admin_audit_logs` are append-only event logs with timestamped foreign keys.
4. **Soft Revocations & Expirations**:
   - Refresh tokens and sessions carry `(user_id, revoked_at)` and `(expires_at)` composite indexes for high-speed auth verification.

