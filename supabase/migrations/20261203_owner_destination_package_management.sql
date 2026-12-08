-- Tripora Owner Destination & Travel Package Management Migration
-- Non-destructive extension to existing destinations & travel_packages tables + Storage bucket.

-- ============================================================================
-- 1. EXTEND DESTINATIONS TABLE (Attractions, Visibility & Publish State)
-- ============================================================================
ALTER TABLE public.destinations
  ADD COLUMN IF NOT EXISTS location TEXT,
  ADD COLUMN IF NOT EXISTS highlight TEXT,
  ADD COLUMN IF NOT EXISTS category TEXT,
  ADD COLUMN IF NOT EXISTS attractions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_visible BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

DROP POLICY IF EXISTS "Allow public read access to destinations" ON public.destinations;
CREATE POLICY "Allow public read access to destinations"
  ON public.destinations FOR SELECT
  USING (is_published = true AND is_visible = true);

-- ============================================================================
-- 2. EXTEND TRAVEL PACKAGES TABLE (Publishing Status, Gallery, Policies)
-- ============================================================================
ALTER TABLE public.travel_packages
  ADD COLUMN IF NOT EXISTS publish_status TEXT NOT NULL DEFAULT 'published'
    CHECK (publish_status IN ('draft', 'published', 'unpublished', 'archived')),
  ADD COLUMN IF NOT EXISTS gallery_images JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS accommodation_details TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS transportation_details TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS cancellation_policy TEXT NOT NULL DEFAULT '';

DROP POLICY IF EXISTS "Allow public read active travel packages" ON public.travel_packages;
CREATE POLICY "Allow public read active travel packages"
  ON public.travel_packages FOR SELECT
  USING (is_active = true AND publish_status = 'published');

-- ============================================================================
-- 3. SUPABASE STORAGE BUCKET FOR DESTINATION & PACKAGE PHOTOGRAPHY
-- ============================================================================
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'tripora-media',
  'tripora-media',
  true,
  5242880, -- 5 MB limit
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "Allow public read tripora media" ON storage.objects;
CREATE POLICY "Allow public read tripora media"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'tripora-media');
