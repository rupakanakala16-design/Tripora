-- Tripora: Razorpay Webhook Idempotency Events Ledger
-- Protects against duplicate webhook deliveries (x-razorpay-event-id / event_key uniqueness).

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

CREATE INDEX IF NOT EXISTS idx_razorpay_webhook_events_order_id
  ON public.razorpay_webhook_events (razorpay_order_id, created_at DESC);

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
