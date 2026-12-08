-- Tripora Supabase Customer Authentication & Profiles Migration
-- Enhances existing public.profiles table for Google OAuth & Email/Password sign-in
-- and links new auth.users automatically as 'customer' (never granting owner/admin roles).

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS avatar_url TEXT,
  ADD COLUMN IF NOT EXISTS auth_provider TEXT NOT NULL DEFAULT 'email',
  ADD COLUMN IF NOT EXISTS last_sign_in_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_email ON public.profiles (LOWER(email));

-- Ensure customers can insert/update their own safe profile fields (never changing role)
DROP POLICY IF EXISTS "Users can update own safe profile" ON public.profiles;
CREATE POLICY "Users can update own safe profile"
  ON public.profiles FOR UPDATE
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id AND role = 'customer');

-- Automatically provision a customer profile when a user signs up via Email or Google OAuth
CREATE OR REPLACE FUNCTION public.handle_new_tripora_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  derived_name TEXT;
  derived_avatar TEXT;
  derived_provider TEXT;
BEGIN
  derived_name := COALESCE(
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
    NULLIF(TRIM(NEW.raw_user_meta_data ->> 'name'), ''),
    SPLIT_PART(COALESCE(NEW.email, 'Traveller'), '@', 1)
  );
  derived_avatar := NULLIF(
    TRIM(COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture', '')),
    ''
  );
  derived_provider := COALESCE(
    NULLIF(TRIM(NEW.raw_app_meta_data ->> 'provider'), ''),
    'email'
  );

  INSERT INTO public.profiles (
    id,
    email,
    full_name,
    avatar_url,
    auth_provider,
    role,
    last_sign_in_at
  )
  VALUES (
    NEW.id,
    LOWER(NEW.email),
    derived_name,
    derived_avatar,
    derived_provider,
    'customer',
    NOW()
  )
  ON CONFLICT (id) DO UPDATE SET
    email = COALESCE(EXCLUDED.email, public.profiles.email),
    full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
    avatar_url = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url),
    auth_provider = COALESCE(EXCLUDED.auth_provider, public.profiles.auth_provider),
    last_sign_in_at = NOW(),
    updated_at = NOW();

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_tripora ON auth.users;
CREATE TRIGGER on_auth_user_created_tripora
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_tripora_user();
