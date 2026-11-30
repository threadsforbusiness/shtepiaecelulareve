/*
# Add explicit deny policies for internal security tables

1. New Tables
- None.

2. New Columns
- None.

3. Modified Tables
- `admin_login_failures` — adds explicit deny policies for anon and authenticated roles; the service role remains the only application path.
- `storage.buckets_analytics` — adds administrator-only write policies so its existing platform grants cannot be used without `is_admin()`.

4. Security
- Internal rate-limit data has explicit deny-by-default RLS policies.
- Storage analytics writes require an administrator session.

5. Important Notes
- No rows are changed or deleted.
- Service-role operations continue to bypass RLS as intended for the login Edge Function.
*/

DROP POLICY IF EXISTS "deny anon admin login failures select" ON public.admin_login_failures;
CREATE POLICY "deny anon admin login failures select" ON public.admin_login_failures FOR SELECT TO anon, authenticated USING (false);
DROP POLICY IF EXISTS "deny anon admin login failures insert" ON public.admin_login_failures;
CREATE POLICY "deny anon admin login failures insert" ON public.admin_login_failures FOR INSERT TO anon, authenticated WITH CHECK (false);
DROP POLICY IF EXISTS "deny anon admin login failures update" ON public.admin_login_failures;
CREATE POLICY "deny anon admin login failures update" ON public.admin_login_failures FOR UPDATE TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "deny anon admin login failures delete" ON public.admin_login_failures;
CREATE POLICY "deny anon admin login failures delete" ON public.admin_login_failures FOR DELETE TO anon, authenticated USING (false);

DROP POLICY IF EXISTS "admin storage analytics insert" ON storage.buckets_analytics;
CREATE POLICY "admin storage analytics insert" ON storage.buckets_analytics FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "admin storage analytics update" ON storage.buckets_analytics;
CREATE POLICY "admin storage analytics update" ON storage.buckets_analytics FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "admin storage analytics delete" ON storage.buckets_analytics;
CREATE POLICY "admin storage analytics delete" ON storage.buckets_analytics FOR DELETE TO authenticated USING (public.is_admin());