-- Migration: Booking retrieval reliability, user ownership indexes & departure uniqueness
-- Run in Supabase SQL Editor after supabase/schema.sql

CREATE INDEX IF NOT EXISTS idx_bookings_visitor_created ON public.bookings (visitor_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_user_created ON public.bookings (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_bookings_reference_upper ON public.bookings (UPPER(booking_reference));

-- Ensure package_departures supports idempotent upsert on (package_id, departure_date)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'package_departures_unique_date'
  ) THEN
    ALTER TABLE public.package_departures
      ADD CONSTRAINT package_departures_unique_date UNIQUE (package_id, departure_date);
  END IF;
END $$;
