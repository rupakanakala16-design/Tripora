-- Tripora Supabase PostgreSQL Schema
-- Run this script in your Supabase Project SQL Editor.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ============================================================================
-- 1. DESTINATIONS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.destinations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  description TEXT NOT NULL,
  coordinates TEXT NOT NULL,
  elevation TEXT NOT NULL,
  season TEXT NOT NULL,
  image_url TEXT NOT NULL,
  location TEXT,
  highlight TEXT,
  category TEXT,
  attractions JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_published BOOLEAN NOT NULL DEFAULT true,
  is_visible BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_destinations_name ON public.destinations (name);
CREATE INDEX IF NOT EXISTS idx_destinations_region ON public.destinations (region);

-- ============================================================================
-- 2. FAVORITES TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.favorites (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT NOT NULL,
  destination_id TEXT NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT favorites_visitor_destination_unique UNIQUE (visitor_id, destination_id)
);

CREATE INDEX IF NOT EXISTS idx_favorites_visitor_id ON public.favorites (visitor_id);
CREATE INDEX IF NOT EXISTS idx_favorites_destination_id ON public.favorites (destination_id);
CREATE INDEX IF NOT EXISTS idx_favorites_created_at ON public.favorites (created_at DESC);

-- ============================================================================
-- 3. TRIPS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.trips (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  visitor_id TEXT NOT NULL,
  destination_id TEXT NOT NULL REFERENCES public.destinations(id) ON DELETE CASCADE,
  travel_mood TEXT NOT NULL,
  itinerary JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trips_visitor_id ON public.trips (visitor_id);
CREATE INDEX IF NOT EXISTS idx_trips_destination_id ON public.trips (destination_id);
CREATE INDEX IF NOT EXISTS idx_trips_created_at ON public.trips (created_at DESC);

-- ============================================================================
-- 4. ROW LEVEL SECURITY (RLS)
-- Server-side Route Handlers use SUPABASE_SERVICE_ROLE_KEY (which bypasses RLS).
-- Public read access is enabled for destinations; favorites and trips remain
-- locked down when using anon keys unless authenticated policies are added later.
-- ============================================================================
ALTER TABLE public.destinations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trips ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read access to destinations" ON public.destinations;
CREATE POLICY "Allow public read access to destinations"
  ON public.destinations
  FOR SELECT
  USING (is_published = true AND is_visible = true);

-- ============================================================================
-- 5. INITIAL SEED DATA (Matching existing Tripora frontend destinations)
-- ============================================================================
INSERT INTO public.destinations (id, name, region, description, coordinates, elevation, season, image_url)
VALUES
  (
    'dolomites',
    'Dolomites',
    'Northern Alps, Italy',
    'Dramatic limestone spires glowing in warm alpine amber light',
    '46°26''N 11°51''E',
    '2,450m',
    'Autumn Sunset',
    '/destinations/dolomites.jpg'
  ),
  (
    'kyoto',
    'Kyoto Arashiyama',
    'Kansai, Japan',
    'Atmospheric cedar forests with quiet lantern-lit stone pathways',
    '35°00''N 135°40''E',
    '380m',
    'Dusk Twilight',
    '/tripora-kyoto.jpg'
  ),
  (
    'patagonia',
    'Torres del Paine',
    'Magallanes, Chile',
    'Turquoise glacial lakes reflecting early morning golden sunbursts',
    '51°15''S 72°58''W',
    '1,200m',
    'Dawn Glacial',
    '/destinations/torres-del-paine.jpg'
  ),
  (
    'sahara',
    'Erg Chebbi',
    'Merzouga, Morocco',
    'Endless sculpted terracotta dunes casting long cinematic shadows',
    '31°12''N 03°58''W',
    '740m',
    'Golden Hour',
    '/destinations/erg-chebbi.jpg'
  ),
  (
    'paris',
    'Paris',
    'Île-de-France, France',
    'Springtime boulevards framed by cherry blossoms and iron-lace silhouettes at twilight',
    '48°51''N 02°21''E',
    '35m',
    'Sakura Spring',
    '/tripora-paris.jpg'
  ),
  (
    'taj-mahal',
    'Taj Mahal',
    'Dharmapuri, Forest Colony, Agra',
    'Home to the magnificent Taj Mahal, a timeless symbol of love, architecture and unforgettable beauty.',
    '27°10''N 78°02''E',
    '171m',
    'Sunrise & Moonlight',
    '/tanarch-taj.jpg'
  ),
  (
    'agra-fort',
    'Agra Fort',
    'Rajakbazar, Agra',
    'A colossal 16th-century fortress of red sandstone commanding the Yamuna River. Once the imperial seat of the Mughal emperors before the capital shifted to Delhi.',
    '27°10''N 78°01''E',
    '175m',
    'Golden Hour',
    '/destinations/agra-fort.jpg'
  ),
  (
    'itmad-ud-daulah',
    'Itmad-ud-Daulah',
    'Moti Bagh, Agra',
    'Often hailed as the exquisite architectural draft for the Taj Mahal. Built by Queen Nur Jahan, featuring pure Rajasthan white marble adorned with delicate pietra dura inlays.',
    '27°11''N 78°01''E',
    '168m',
    'Afternoon Glow',
    '/destinations/itmad-ud-daulah.jpg'
  ),
  (
    'mehtab-bagh',
    'Mehtab Bagh',
    'Yamuna River, Agra',
    'The fabled Charbagh botanical sanctuary positioned directly opposite the Taj Mahal across the calm Yamuna River. The premier viewpoint for watching sunset colors transform the ivory marble.',
    '27°10''N 78°02''E',
    '165m',
    'Sunset Twilight',
    '/destinations/mehtab-bagh.jpg'
  ),
  (
    'fatehpur-sikri',
    'Fatehpur Sikri',
    'Fatehpur Sikri, Agra',
    'An exceptionally preserved 16th-century Mughal red sandstone imperial capital founded by Emperor Akbar. Home to the towering Buland Darwaza (''Gate of Magnificence'') and serene white marble courtyards.',
    '27°05''N 77°39''E',
    '210m',
    'Winter Morning',
    '/destinations/fatehpur-sikri.jpg'
  ),
  (
    'sadar-bazaar',
    'Sadar Bazaar',
    'Agra, India',
    'The pulsating cultural heart of Agra. Lined with artisan leather workshops, authentic Agra Petha sweet confectioners, hand-carved marble inlay ateliers, and glowing brass lantern bazaars.',
    '27°09''N 78°00''E',
    '170m',
    'Evening Lanterns',
    '/destinations/sadar-bazaar.jpg'
  )
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  region = EXCLUDED.region,
  description = EXCLUDED.description,
  coordinates = EXCLUDED.coordinates,
  elevation = EXCLUDED.elevation,
  season = EXCLUDED.season,
  image_url = EXCLUDED.image_url;

-- ============================================================================
-- 6. CUSTOMER BOOKING SYSTEM EXTENSIONS (Packages, Custom Quotes, Bookings)
-- ============================================================================
ALTER TABLE public.favorites
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_favorites_user_id ON public.favorites (user_id);

ALTER TABLE public.trips
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_trips_user_id ON public.trips (user_id);

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT,
  full_name TEXT,
  phone TEXT,
  avatar_url TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'owner', 'admin')),
  last_sign_in_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
  gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  accommodation_details TEXT NOT NULL DEFAULT '',
  transportation_details TEXT NOT NULL DEFAULT '',
  cancellation_policy TEXT NOT NULL DEFAULT '',
  inclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  itinerary JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  publish_status TEXT NOT NULL DEFAULT 'published'
    CHECK (publish_status IN ('draft', 'published', 'unpublished', 'archived')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_travel_packages_destination ON public.travel_packages (destination_id);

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

CREATE TABLE IF NOT EXISTS public.custom_trip_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_reference TEXT UNIQUE,
  visitor_id TEXT NOT NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  trip_id UUID REFERENCES public.trips(id) ON DELETE SET NULL,
  destination_id TEXT REFERENCES public.destinations(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  custom_destination TEXT,
  contact_name TEXT NOT NULL DEFAULT '',
  contact_email TEXT NOT NULL DEFAULT '',
  contact_phone TEXT NOT NULL DEFAULT '',
  travel_mood TEXT,
  preferred_start_date DATE,
  preferred_end_date DATE,
  days_count INTEGER NOT NULL DEFAULT 3,
  travelers_count INTEGER NOT NULL DEFAULT 2 CHECK (travelers_count > 0),
  accommodation_preference TEXT NOT NULL DEFAULT '',
  transport_preference TEXT NOT NULL DEFAULT '',
  activities_summary TEXT NOT NULL DEFAULT '',
  estimated_budget NUMERIC(12, 2),
  itinerary JSONB NOT NULL DEFAULT '{}'::jsonb,
  special_notes TEXT,
  change_request_message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'submitted'
    CHECK (status IN (
      'submitted',
      'under_review',
      'draft',
      'sent',
      'quoted',
      'accepted',
      'change_requested',
      'declined',
      'expired',
      'booked',
      'cancelled'
    )),
  owner_approved BOOLEAN NOT NULL DEFAULT false,
  is_demo_seed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.trip_quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.custom_trip_requests(id) ON DELETE CASCADE,
  destination_id TEXT REFERENCES public.destinations(id) ON DELETE RESTRICT,
  version INTEGER NOT NULL DEFAULT 1,
  title TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  travellers_count INTEGER NOT NULL DEFAULT 2,
  per_person_price NUMERIC(12, 2),
  tax_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  cost_breakdown JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal_amount NUMERIC(12, 2) NOT NULL CHECK (subtotal_amount >= 0),
  discount_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (discount_amount >= 0),
  tax_amount NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (tax_amount >= 0),
  agreed_price NUMERIC(12, 2) NOT NULL CHECK (agreed_price >= 0),
  payment_terms TEXT NOT NULL DEFAULT 'Payment upon booking confirmation once online checkout is active.',
  proposed_itinerary JSONB NOT NULL DEFAULT '[]'::jsonb,
  inclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  exclusions JSONB NOT NULL DEFAULT '[]'::jsonb,
  optional_addons JSONB NOT NULL DEFAULT '[]'::jsonb,
  owner_notes TEXT,
  customer_change_message TEXT NOT NULL DEFAULT '',
  valid_until TIMESTAMPTZ,
  owner_approved BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN (
      'draft',
      'sent',
      'pending_owner_approval',
      'owner_approved',
      'accepted',
      'change_requested',
      'declined',
      'rejected',
      'expired',
      'withdrawn'
    )),
  sent_at TIMESTAMPTZ,
  accepted_at TIMESTAMPTZ,
  declined_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.quotation_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id UUID NOT NULL REFERENCES public.custom_trip_requests(id) ON DELETE CASCADE,
  quotation_id UUID REFERENCES public.trip_quotations(id) ON DELETE SET NULL,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'owner', 'system')),
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'request_submitted',
      'marked_under_review',
      'draft_saved',
      'quotation_sent',
      'quotation_updated',
      'change_requested',
      'quotation_accepted',
      'quotation_declined',
      'quotation_expired',
      'booking_created'
    )
  ),
  summary TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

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
    CHECK (booking_status IN ('pending', 'awaiting_confirmation', 'confirmed', 'rejected', 'cancelled')),
  payment_status TEXT NOT NULL DEFAULT 'not_started'
    CHECK (payment_status IN ('not_started', 'pending', 'partially_paid', 'paid', 'verified', 'failed', 'refunded')),
  payment_plan TEXT NOT NULL DEFAULT 'full'
    CHECK (payment_plan IN ('full', 'advance')),
  advance_percent NUMERIC(5, 2) NOT NULL DEFAULT 20.00,
  amount_payable_now NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (amount_payable_now >= 0),
  amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (amount_paid >= 0),
  remaining_balance NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (remaining_balance >= 0),
  internal_notes TEXT NOT NULL DEFAULT '',
  rejection_reason TEXT,
  cancellation_reason TEXT,
  confirmed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  payment_provider TEXT,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  razorpay_signature_verified BOOLEAN NOT NULL DEFAULT false,
  paid_at TIMESTAMPTZ,
  payment_failure_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT bookings_type_reference_check CHECK (
    (booking_type = 'fixed_package' AND package_id IS NOT NULL AND quotation_id IS NULL) OR
    (booking_type = 'custom_trip' AND quotation_id IS NOT NULL AND package_id IS NULL)
  )
);

CREATE TABLE IF NOT EXISTS public.booking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'owner', 'system')),
  event_type TEXT NOT NULL CHECK (
    event_type IN ('created', 'confirmed', 'rejected', 'cancelled', 'note_added', 'payment_updated')
  ),
  summary TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_events_booking_id ON public.booking_events (booking_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.booking_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  booking_reference TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'razorpay_test',
  payment_method TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT false,
  payment_plan TEXT NOT NULL DEFAULT 'full'
    CHECK (payment_plan IN ('full', 'advance', 'remaining_balance')),
  razorpay_order_id TEXT UNIQUE NOT NULL,
  razorpay_payment_id TEXT,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  amount_inr NUMERIC(12, 2) NOT NULL CHECK (amount_inr >= 0),
  currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency = 'INR'),
  status TEXT NOT NULL DEFAULT 'created'
    CHECK (status IN ('created', 'pending', 'verified', 'failed', 'cancelled')),
  signature_verified BOOLEAN NOT NULL DEFAULT false,
  failure_code TEXT,
  failure_reason TEXT,
  paid_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_payments_booking_id ON public.booking_payments (booking_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.razorpay_webhook_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_key TEXT UNIQUE NOT NULL,
  event_type TEXT NOT NULL,
  razorpay_order_id TEXT,
  razorpay_payment_id TEXT,
  booking_id UUID REFERENCES public.bookings(id) ON DELETE SET NULL,
  payload_hash TEXT NOT NULL,
  processing_status TEXT NOT NULL DEFAULT 'processed'
    CHECK (processing_status IN ('processed', 'ignored', 'failed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_razorpay_webhook_events_order_id ON public.razorpay_webhook_events (razorpay_order_id, created_at DESC);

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

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.travel_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.package_departures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_trip_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.trip_quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read active travel packages" ON public.travel_packages;
CREATE POLICY "Allow public read active travel packages"
  ON public.travel_packages FOR SELECT
  USING (is_active = true AND publish_status = 'published');

DROP POLICY IF EXISTS "Allow public read package departures" ON public.package_departures;
CREATE POLICY "Allow public read package departures"
  ON public.package_departures FOR SELECT
  USING (true);

DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Users can update own safe profile" ON public.profiles;
CREATE POLICY "Users can update own safe profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id AND role = 'customer');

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

ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners can view booking events" ON public.booking_events;
CREATE POLICY "Owners can view booking events"
  ON public.booking_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin')
    )
  );

ALTER TABLE public.quotation_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and owners view quotation events" ON public.quotation_events;
CREATE POLICY "Users and owners view quotation events"
  ON public.quotation_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.custom_trip_requests r
      WHERE r.id = request_id AND (
        (auth.uid() IS NOT NULL AND r.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin'))
      )
    )
  );

ALTER TABLE public.booking_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users and owners view booking payments" ON public.booking_payments;
CREATE POLICY "Users and owners view booking payments"
  ON public.booking_payments FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.bookings b
      WHERE b.id = booking_id AND (
        (auth.uid() IS NOT NULL AND b.user_id = auth.uid())
        OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin'))
      )
    )
  );

DROP POLICY IF EXISTS "Users can manage own favorites" ON public.favorites;
CREATE POLICY "Users can manage own favorites"
  ON public.favorites FOR ALL
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can manage own trips" ON public.trips;
CREATE POLICY "Users can manage own trips"
  ON public.trips FOR ALL
  USING (auth.uid() IS NOT NULL AND auth.uid() = user_id)
  WITH CHECK (auth.uid() IS NOT NULL AND auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.handle_new_tripora_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  derived_name TEXT;
  derived_avatar TEXT;
  derived_provider TEXT;
BEGIN
  derived_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    SPLIT_PART(COALESCE(NEW.email, 'Traveller'), '@', 1)
  );
  derived_avatar := NULLIF(
    TRIM(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture', '')),
    ''
  );
  derived_provider := COALESCE(
    NULLIF(TRIM(NEW.raw_app_meta_data ->> 'provider'), ''),
    'email'
  );

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    auth_provider,
    role,
    last_sign_in_at
  )
  VALUES (
    NEW.id,
    LOWER(NEW.email),
    derived_name,
    derived_avatar,
    derived_provider,
    'customer',
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    auth_provider = COALESCE(EXCLUDED.auth_provider, public.profiles.auth_provider),
    last_sign_in_at = NOW(),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_tripora ON auth.users;
CREATE TRIGGER on_auth_user_created_tripora
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_tripora_user();

ALTER TABLE public.razorpay_webhook_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Owners view razorpay webhook events" ON public.razorpay_webhook_events;
CREATE POLICY "Owners view razorpay webhook events"
  ON public.razorpay_webhook_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin')
    )
  );
