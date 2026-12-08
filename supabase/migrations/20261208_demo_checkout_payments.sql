-- Tripora Student Demo Checkout Extension
-- Keeps simulated demo payments clearly labelled (is_demo = true, provider = 'demo_mode')
-- separate from actual Razorpay gateway transactions on public.booking_payments.

ALTER TABLE public.booking_payments
  ADD COLUMN IF NOT EXISTS payment_method TEXT,
  ADD COLUMN IF NOT EXISTS is_demo BOOLEAN NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_booking_payments_is_demo
  ON public.booking_payments (booking_id, is_demo, created_at DESC);
