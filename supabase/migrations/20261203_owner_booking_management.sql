-- Tripora Owner Booking Management Migration
-- Non-destructive extension to existing bookings schema (no duplicate booking tables).

ALTER TABLE public.bookings
  DROP CONSTRAINT IF EXISTS bookings_booking_status_check;

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_booking_status_check
  CHECK (booking_status IN ('pending', 'awaiting_confirmation', 'confirmed', 'rejected', 'cancelled'));

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS internal_notes TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_reason TEXT,
  ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ;

-- ============================================================================
-- BOOKING AUDIT HISTORY EVENTS TABLE
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.booking_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  actor_type TEXT NOT NULL CHECK (actor_type IN ('customer', 'owner', 'system')),
  event_type TEXT NOT NULL CHECK (
    event_type IN (
      'created',
      'confirmed',
      'rejected',
      'cancelled',
      'note_added',
      'payment_updated'
    )
  ),
  summary TEXT NOT NULL,
  previous_status TEXT,
  new_status TEXT,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_booking_events_booking_id ON public.booking_events (booking_id, created_at DESC);

ALTER TABLE public.booking_events ENABLE ROW LEVEL SECURITY;

-- Only authenticated owners/admins (or server service-role routes) can read audit history & internal notes
DROP POLICY IF EXISTS "Owners can view booking events" ON public.booking_events;
CREATE POLICY "Owners can view booking events"
  ON public.booking_events FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role IN ('owner', 'admin')
    )
  );
