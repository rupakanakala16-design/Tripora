-- Tripora Cashfree Payments Sandbox (TEST MODE) non-destructive migration
-- Preserves all existing database tables, columns, and historical Razorpay/PayU/Demo payment records.
-- Never drops tables or deletes historical transactions.

ALTER TABLE public.booking_payments
  ALTER COLUMN provider SET DEFAULT 'cashfree_sandbox';

CREATE INDEX IF NOT EXISTS idx_booking_payments_provider
  ON public.booking_payments (provider, created_at DESC);
