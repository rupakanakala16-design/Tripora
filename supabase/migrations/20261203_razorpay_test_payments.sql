-- Tripora: Razorpay Test Mode Payment Integration Migration
-- Reuses existing public.bookings table and adds booking_payments audit ledger.

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS payment_failure_reason TEXT;

CREATE TABLE IF NOT EXISTS public.booking_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  booking_reference TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'razorpay_test',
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

CREATE INDEX IF NOT EXISTS idx_booking_payments_booking_id
  ON public.booking_payments (booking_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_booking_payments_order_id
  ON public.booking_payments (razorpay_order_id);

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
