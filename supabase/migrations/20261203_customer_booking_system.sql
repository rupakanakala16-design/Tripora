-- Tripora Customer Booking System Migration
-- Non-destructive incremental migration extending existing schema (destinations, favorites, trips).

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. ADDITIVE COLUMNS ON EXISTING TABLES (Preserves existing data & structure)
-- ============================================================================
ALTER TABLE public.favorites
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON public.favorites (user_id);

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_trips_user_id ON public.trips (user_id);

-- ============================================================================
-- 2. PROFILES TABLE (Prepared for Phase 2 Google OAuth & Role Management)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'owner', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 3. FIXED TRAVEL PACKAGES & DEPARTURE AVAILABILITY
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.travel_packages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  destination_id TEXT NOT NULL REFERENCES public.destinations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  subtitle TEXT NOT NULL DEFAULT '',
  summary TEXT NOT NULL,
  duration_days INTEGER NOT NULL CHECK (duration_days > 0),
  duration_nights INTEGER NOT NULL CHECK (duration_nights >= 0),
  price_per_person NUMERIC(12, 2) NOT NULL CHECK (price_per_person >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',
  max_guests_per_booking INTEGER NOT NULL DEFAULT 10 CHECK (max_guests_per_booking > 0),
  tax_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00 CHECK (tax_rate_percent >= 0),
  group_discount_threshold INTEGER NOT NULL DEFAULT 4,
  group_discount_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  image_url TEXT NOT NULL,
  inclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  itinerary JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_travel_packages_destination ON public.travel_packages (destination_id);
CREATE INDEX IF NOT EXISTS idx_travel_packages_active ON public.travel_packages (is_active);

CREATE TABLE IF NOT EXISTS public.package_departures (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  package_id UUID NOT NULL REFERENCES public.travel_packages(id) ON DELETE CASCADE,
  departure_date DATE NOT NULL,
  return_date DATE NOT NULL,
  total_slots INTEGER NOT NULL CHECK (total_slots > 0),
  booked_slots INTEGER NOT NULL DEFAULT 0 CHECK (booked_slots >= 0 AND booked_slots <= total_slots),
  is_available BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT package_departures_unique_date UNIQUE (package_id, departure_date),
  CONSTRAINT package_departures_valid_dates CHECK (return_date >= departure_date)
);

CREATE INDEX IF NOT EXISTS idx_package_departures_package ON public.package_departures (package_id, departure_date);

-- ============================================================================
-- 4. CUSTOM TRIP REQUESTS & OWNER QUOTATIONS
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.custom_trip_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  destination_id TEXT REFERENCES public.destinations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  custom_destination TEXT,
  travel_mood TEXT,
  preferred_start_date DATE,
  preferred_end_date DATE,
  travelers_count INTEGER NOT NULL DEFAULT 2 CHECK (travelers_count > 0),
  itinerary JSONB NOT NULL DEFAULT '{}'::jsonb,
  special_notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN ('submitted', 'under_review', 'quoted', 'accepted', 'booked', 'declined', 'cancelled')),
  owner_approved BOOLEAN NOT NULL DEFAULT false,
  is_demo_seed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_trip_requests_visitor ON public.custom_trip_requests (visitor_id);
CREATE INDEX IF NOT EXISTS idx_custom_trip_requests_user ON public.custom_trip_requests (user_id);

CREATE TABLE IF NOT EXISTS public.trip_quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.custom_trip_requests(id) ON DELETE CASCADE,
  destination_id TEXT REFERENCES public.destinations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  cost_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  agreed_price NUMERIC(12, 2) NOT NULL CHECK (agreed_price >= 0),
  inclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  owner_notes TEXT,
  valid_until TIMESTAMPTZ,
  owner_approved BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'pending_owner_approval'
    CHECK (status IN ('pending_owner_approval', 'owner_approved', 'accepted', 'rejected', 'expired')),
  accepted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trip_quotations_request ON public.trip_quotations (request_id);

-- ============================================================================
-- 5. UNIFIED CUSTOMER BOOKINGS TABLE (Fixed Packages + Accepted Custom Quotes)
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_reference TEXT UNIQUE NOT NULL,
  booking_type TEXT NOT NULL CHECK (booking_type IN ('fixed_package', 'custom_trip')),
  visitor_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  access_token_hash TEXT NOT NULL,
  idempotency_key TEXT UNIQUE NOT NULL,

  destination_id TEXT REFERENCES public.destinations(id) ON DELETE RESTRICT,
  destination_name TEXT NOT NULL,
  destination_image TEXT NOT NULL,

  package_id UUID REFERENCES public.travel_packages(id) ON DELETE RESTRICT,
  package_slug TEXT,
  departure_id UUID REFERENCES public.package_departures(id) ON DELETE RESTRICT,

  custom_request_id UUID REFERENCES public.custom_trip_requests(id) ON DELETE RESTRICT,
  quotation_id UUID REFERENCES public.trip_quotations(id) ON DELETE RESTRICT,

  trip_title TEXT NOT NULL,
  departure_date DATE NOT NULL,
  return_date DATE,
  traveller_count INTEGER NOT NULL CHECK (traveller_count > 0),

  primary_contact JSONB NOT NULL,
  additional_travellers JSONB NOT NULL DEFAULT '[]'::jsonb,
  booking_notes TEXT NOT NULL DEFAULT '',
  selected_addons JSONB NOT NULL DEFAULT '[]'::jsonb,

  price_snapshot JSONB NOT NULL,
  total_amount NUMERIC(12, 2) NOT NULL CHECK (total_amount >= 0),
  currency TEXT NOT NULL DEFAULT 'INR',

  booking_status TEXT NOT NULL DEFAULT 'awaiting_confirmation'
    CHECK (booking_status IN ('pending', 'awaiting_confirmation', 'confirmed', 'cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (payment_status IN ('not_started', 'pending', 'verified', 'failed', 'refunded')),

  -- Razorpay-ready columns (Phase 2)
  payment_provider TEXT,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  razorpay_signature_verified BOOLEAN NOT NULL DEFAULT false,

  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT bookings_type_reference_check CHECK (
    (booking_type = 'fixed_package' AND package_id IS NOT NULL AND quotation_id IS NULL) OR
    (booking_type = 'custom_trip' AND quotation_id IS NOT NULL AND package_id IS NULL)
  )
);

CREATE INDEX IF NOT EXISTS idx_bookings_visitor_id ON public.bookings (visitor_id);
CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON public.bookings (user_id);
CREATE INDEX IF NOT EXISTS idx_bookings_reference ON public.bookings (booking_reference);
CREATE INDEX IF NOT EXISTS idx_bookings_created_at ON public.bookings (created_at DESC);

-- ============================================================================
-- 6. ATOMIC OVERBOOKING PREVENTION RPC FUNCTIONS
-- ============================================================================
CREATE OR REPLACE FUNCTION public.reserve_package_departure_slots(
  p_departure_id UUID,
  p_slots INTEGER
)
RETURNS TABLE (
  departure_id UUID,
  remaining_slots INTEGER
)
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF p_slots IS NULL OR p_slots <= 0 THEN
    RAISE EXCEPTION 'Traveller count must be positive';
  END IF;

  RETURN QUERY
  UPDATE public.package_departures d
  SET
    booked_slots = d.booked_slots + p_slots,
    is_available = (d.booked_slots + p_slots < d.total_slots)
  WHERE d.id = p_departure_id
    AND d.is_available = true
    AND d.departure_date >= CURRENT_DATE
    AND (d.booked_slots + p_slots) <= d.total_slots
  RETURNING d.id, (d.total_slots - d.booked_slots);
END;
$$;

CREATE OR REPLACE FUNCTION public.release_package_departure_slots(
  p_departure_id UUID,
  p_slots INTEGER
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
BEGIN
  IF p_slots IS NULL OR p_slots <= 0 THEN
    RETURN;
  END IF;

  UPDATE public.package_departures d
  SET
    booked_slots = GREATEST(0, d.booked_slots - p_slots),
    is_available = true
  WHERE d.id = p_departure_id;
END;
$$;

-- ============================================================================
-- 7. ROW LEVEL SECURITY POLICIES
-- ============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_departures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_trip_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

-- Public catalog read for active packages and departures
DROP POLICY IF EXISTS "Allow public read active travel packages" ON public.travel_packages;
CREATE POLICY "Allow public read active travel packages"
  ON public.travel_packages FOR SELECT
  USING (is_active = true);

DROP POLICY IF EXISTS "Allow public read package departures" ON public.package_departures;
CREATE POLICY "Allow public read package departures"
  ON public.package_departures FOR SELECT
  USING (true);

-- Authenticated user policies (for Google Auth rollout; service role used safely in Next.js Route Handlers)
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can view own bookings" ON public.bookings;
CREATE POLICY "Users can view own bookings"
  ON public.bookings FOR SELECT
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view own custom trip requests" ON public.custom_trip_requests;
CREATE POLICY "Users can view own custom trip requests"
  ON public.custom_trip_requests FOR SELECT
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can view quotes for own requests" ON public.trip_quotations;
CREATE POLICY "Users can view quotes for own requests"
  ON public.trip_quotations FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.custom_trip_requests r
      WHERE r.id = request_id AND auth.uid() IS NOT NULL AND r.user_id = auth.uid()
    )
  );
