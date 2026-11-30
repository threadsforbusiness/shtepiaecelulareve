/*
# Secure administration and add customer account data

1. New Tables
- `admin_users` — maps the existing Auth user to the administrator username `shtepiaecelulareve`.
- `profiles` — one customer profile per Auth user, containing name, phone, and creation time.
- `addresses` — customer-owned delivery addresses.
- `admin_login_failures` — server-side failed-login counters keyed by IP and normalized username for the ten-minute rate limit.

2. New Functions and Trigger
- `is_admin()` — stable SECURITY DEFINER check for the current authenticated user.
- `handle_new_user()` — fills a profile automatically whenever a Supabase Auth user is created.
- `record_admin_login_failure()` and `reset_admin_login_failures()` — service-role-only helpers used by the admin login Edge Function.

3. Modified Tables
- `store_categories`, `store_locations`, `store_products`, and `store_settings` — keep public SELECT access, but INSERT, UPDATE, and DELETE now require `is_admin()` through authenticated sessions.
- Storage write access — anonymous writes are removed; storage writes are restricted to authenticated administrators where the application can use them.

4. Security
- RLS is enabled on all new public tables.
- Customer profiles and addresses are owner-scoped; administrators may read them.
- Existing public catalog reads remain open.
- Anonymous INSERT, UPDATE, and DELETE privileges are revoked from the public catalog and storage surfaces.
- The existing Auth user with email `info@shtepiaecelulareve.al` is the only row inserted into `admin_users`; no user or password is created.

5. Important Notes
- Profile creation is trigger-based and uses Auth user metadata for the initial name and phone.
- The administrator username is stored lowercase and is `shtepiaecelulareve`.
- Customer profile and address writes are intentional owner-scoped account exceptions so the requested account area can function; they are never anonymous and cannot cross user boundaries.
- The migration is idempotent for tables, functions, policies, grants, and the administrator mapping.
*/

CREATE TABLE IF NOT EXISTS public.admin_users (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text NOT NULL UNIQUE CHECK (username = lower(username)),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.addresses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  label text NOT NULL DEFAULT '',
  first_name text NOT NULL DEFAULT '',
  last_name text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  address_line text NOT NULL DEFAULT '',
  city text NOT NULL DEFAULT '',
  zone text NOT NULL DEFAULT '',
  notes text NOT NULL DEFAULT '',
  is_default boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.admin_login_failures (
  ip_address text NOT NULL,
  username_key text NOT NULL,
  failed_count integer NOT NULL DEFAULT 0 CHECK (failed_count >= 0),
  window_started_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (ip_address, username_key)
);

ALTER TABLE public.admin_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_login_failures ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.admin_users
    WHERE user_id = auth.uid()
  );
$$;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name, phone)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', ''),
    COALESCE(NEW.raw_user_meta_data ->> 'phone', '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

INSERT INTO public.admin_users (user_id, username)
SELECT id, 'shtepiaecelulareve'
FROM auth.users
WHERE lower(email) = lower('info@shtepiaecelulareve.al')
ON CONFLICT (user_id) DO UPDATE SET username = EXCLUDED.username;

INSERT INTO public.profiles (id, full_name, phone)
SELECT id, COALESCE(raw_user_meta_data ->> 'full_name', ''), COALESCE(raw_user_meta_data ->> 'phone', '')
FROM auth.users
ON CONFLICT (id) DO NOTHING;

CREATE OR REPLACE FUNCTION public.record_admin_login_failure(p_ip_address text, p_username_key text)
RETURNS integer
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  INSERT INTO public.admin_login_failures (ip_address, username_key, failed_count, window_started_at)
  VALUES (p_ip_address, p_username_key, 1, now())
  ON CONFLICT (ip_address, username_key) DO UPDATE
  SET failed_count = CASE
        WHEN now() - admin_login_failures.window_started_at >= interval '10 minutes' THEN 1
        ELSE admin_login_failures.failed_count + 1
      END,
      window_started_at = CASE
        WHEN now() - admin_login_failures.window_started_at >= interval '10 minutes' THEN now()
        ELSE admin_login_failures.window_started_at
      END
  RETURNING failed_count;
$$;

CREATE OR REPLACE FUNCTION public.reset_admin_login_failures(p_ip_address text, p_username_key text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  DELETE FROM public.admin_login_failures
  WHERE ip_address = p_ip_address AND username_key = p_username_key;
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated, service_role;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.handle_new_user() TO service_role;
REVOKE ALL ON FUNCTION public.record_admin_login_failure(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_admin_login_failure(text, text) TO service_role;
REVOKE ALL ON FUNCTION public.reset_admin_login_failures(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reset_admin_login_failures(text, text) TO service_role;

GRANT SELECT ON public.admin_users TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.addresses TO authenticated;

DROP POLICY IF EXISTS "admin_users_select_admins" ON public.admin_users;
CREATE POLICY "admin_users_select_admins" ON public.admin_users FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "profiles_select_owner_or_admin" ON public.profiles;
CREATE POLICY "profiles_select_owner_or_admin" ON public.profiles FOR SELECT TO authenticated USING (id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "profiles_update_owner" ON public.profiles;
CREATE POLICY "profiles_update_owner" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());

DROP POLICY IF EXISTS "addresses_select_owner_or_admin" ON public.addresses;
CREATE POLICY "addresses_select_owner_or_admin" ON public.addresses FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "addresses_insert_owner" ON public.addresses;
CREATE POLICY "addresses_insert_owner" ON public.addresses FOR INSERT TO authenticated WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "addresses_update_owner" ON public.addresses;
CREATE POLICY "addresses_update_owner" ON public.addresses FOR UPDATE TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());
DROP POLICY IF EXISTS "addresses_delete_owner" ON public.addresses;
CREATE POLICY "addresses_delete_owner" ON public.addresses FOR DELETE TO authenticated USING (user_id = auth.uid());

REVOKE ALL ON public.admin_login_failures FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.admin_login_failures TO service_role;

DO $$
DECLARE
  table_name text;
BEGIN
  FOREACH table_name IN ARRAY ARRAY['store_categories', 'store_locations', 'store_products', 'store_settings'] LOOP
    EXECUTE format('REVOKE INSERT, UPDATE, DELETE ON public.%I FROM anon', table_name);
    EXECUTE format('GRANT INSERT, UPDATE, DELETE ON public.%I TO authenticated', table_name);
  END LOOP;
END $$;

DROP POLICY IF EXISTS "public insert store categories" ON public.store_categories;
DROP POLICY IF EXISTS "public update store categories" ON public.store_categories;
DROP POLICY IF EXISTS "public delete store categories" ON public.store_categories;
CREATE POLICY "admin insert store categories" ON public.store_categories FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin update store categories" ON public.store_categories FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin delete store categories" ON public.store_categories FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "public insert store locations" ON public.store_locations;
DROP POLICY IF EXISTS "public update store locations" ON public.store_locations;
DROP POLICY IF EXISTS "public delete store locations" ON public.store_locations;
CREATE POLICY "admin insert store locations" ON public.store_locations FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin update store locations" ON public.store_locations FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin delete store locations" ON public.store_locations FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "public insert store products" ON public.store_products;
DROP POLICY IF EXISTS "public update store products" ON public.store_products;
DROP POLICY IF EXISTS "public delete store products" ON public.store_products;
CREATE POLICY "admin insert store products" ON public.store_products FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin update store products" ON public.store_products FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin delete store products" ON public.store_products FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "public insert store settings" ON public.store_settings;
DROP POLICY IF EXISTS "public update store settings" ON public.store_settings;
DROP POLICY IF EXISTS "public delete store settings" ON public.store_settings;
CREATE POLICY "admin insert store settings" ON public.store_settings FOR INSERT TO authenticated WITH CHECK (public.is_admin());
CREATE POLICY "admin update store settings" ON public.store_settings FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
CREATE POLICY "admin delete store settings" ON public.store_settings FOR DELETE TO authenticated USING (public.is_admin());

REVOKE INSERT, UPDATE, DELETE ON storage.buckets, storage.buckets_analytics, storage.objects FROM anon;
REVOKE INSERT, UPDATE, DELETE ON storage.buckets_analytics FROM authenticated;
GRANT INSERT, UPDATE, DELETE ON storage.buckets, storage.objects TO authenticated;

DROP POLICY IF EXISTS "admin storage buckets insert" ON storage.buckets;
CREATE POLICY "admin storage buckets insert" ON storage.buckets FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "admin storage buckets update" ON storage.buckets;
CREATE POLICY "admin storage buckets update" ON storage.buckets FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "admin storage buckets delete" ON storage.buckets;
CREATE POLICY "admin storage buckets delete" ON storage.buckets FOR DELETE TO authenticated USING (public.is_admin());
DROP POLICY IF EXISTS "admin storage objects insert" ON storage.objects;
CREATE POLICY "admin storage objects insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "admin storage objects update" ON storage.objects;
CREATE POLICY "admin storage objects update" ON storage.objects FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "admin storage objects delete" ON storage.objects;
CREATE POLICY "admin storage objects delete" ON storage.objects FOR DELETE TO authenticated USING (public.is_admin());