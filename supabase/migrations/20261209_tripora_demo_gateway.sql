-- Tripora Complete Demo Payment Gateway Migration (Additive / Non-Destructive)
-- Preserves all existing tables, historical records, and Cashfree/legacy transactions.

CREATE INDEX IF NOT EXISTS idx_booking_payments_demo_txnid
  ON public.booking_payments (razorpay_order_id, is_demo);

CREATE INDEX IF NOT EXISTS idx_booking_payments_provider_status
  ON public.booking_payments (provider, status, is_demo, created_at DESC);
