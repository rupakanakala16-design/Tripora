-- Tripora Custom Trip Quotation Management Migration
-- Non-destructive extension to custom_trip_requests & trip_quotations + audit table.

-- ============================================================================
-- 1. EXTEND CUSTOM TRIP REQUESTS TABLE
-- ============================================================================
ALTER TABLE public.custom_trip_requests
  ADD COLUMN IF NOT EXISTS request_reference TEXT UNIQUE,
  ADD COLUMN IF NOT EXISTS contact_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_email TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS contact_phone TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS days_count INTEGER NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS accommodation_preference TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS transport_preference TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS activities_summary TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS estimated_budget NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS change_request_message TEXT NOT NULL DEFAULT '';

ALTER TABLE public.custom_trip_requests
  DROP CONSTRAINT IF EXISTS custom_trip_requests_status_check;

ALTER TABLE public.custom_trip_requests
  ADD CONSTRAINT custom_trip_requests_status_check CHECK (
    status IN (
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
    )
  );

-- ============================================================================
-- 2. EXTEND TRIP QUOTATIONS TABLE
-- ============================================================================
ALTER TABLE public.trip_quotations
  ADD COLUMN IF NOT EXISTS version INTEGER NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS travellers_count INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS per_person_price NUMERIC(12, 2),
  ADD COLUMN IF NOT EXISTS tax_rate_percent NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  ADD COLUMN IF NOT EXISTS payment_terms TEXT NOT NULL DEFAULT 'Payment upon booking confirmation once online checkout is active.',
  ADD COLUMN IF NOT EXISTS proposed_itinerary JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS customer_change_message TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS declined_at TIMESTAMPTZ;

ALTER TABLE public.trip_quotations
  DROP CONSTRAINT IF EXISTS trip_quotations_status_check;

ALTER TABLE public.trip_quotations
  ADD CONSTRAINT trip_quotations_status_check CHECK (
    status IN (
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
    )
  );

-- ============================================================================
-- 3. QUOTATION AUDIT EVENTS TABLE
-- ============================================================================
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

CREATE INDEX IF NOT EXISTS idx_quotation_events_request ON public.quotation_events (request_id, created_at DESC);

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
