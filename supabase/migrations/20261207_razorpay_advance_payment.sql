-- Tripora: Razorpay Full Payment + Advance Payment (20% configurable) Migration
-- Safely extends public.bookings and public.booking_payments without duplicating tables.

DO $$
DECLARE
  c_name text;
BEGIN
  FOR c_name IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'public.bookings'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%payment_status%'
  LOOP
    EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT %I', c_name);
  END LOOP;
END $$;

ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_plan TEXT NOT NULL DEFAULT 'full'
    CHECK (payment_plan IN ('full', 'advance')),
  ADD COLUMN IF NOT EXISTS advance_percent NUMERIC(5, 2) NOT NULL DEFAULT 20.00
    CHECK (advance_percent > 0 AND advance_percent < 100),
  ADD COLUMN IF NOT EXISTS amount_payable_now NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (amount_payable_now >= 0),
  ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (amount_paid >= 0),
  ADD COLUMN IF NOT EXISTS remaining_balance NUMERIC(12, 2) NOT NULL DEFAULT 0
    CHECK (remaining_balance >= 0);

ALTER TABLE public.bookings
  ADD CONSTRAINT bookings_payment_status_check
  CHECK (payment_status IN ('not_started', 'pending', 'partially_paid', 'paid', 'verified', 'failed', 'refunded'));

UPDATE public.bookings
SET
  amount_paid = CASE
    WHEN payment_status IN ('paid', 'verified') THEN total_amount
    ELSE amount_paid
  END,
  remaining_balance = CASE
    WHEN payment_status IN ('paid', 'verified') THEN 0
    ELSE GREATEST(0, total_amount - amount_paid)
  END,
  amount_payable_now = CASE
    WHEN payment_status IN ('paid', 'verified') THEN 0
    ELSE GREATEST(0, total_amount - amount_paid)
  END;

ALTER TABLE public.booking_payments
  ADD COLUMN IF NOT EXISTS payment_plan TEXT NOT NULL DEFAULT 'full'
    CHECK (payment_plan IN ('full', 'advance', 'remaining_balance'));