/*
# Close inherited anonymous write grants

1. New Tables
- None.

2. New Columns
- None.

3. Modified Tables
- `admin_users`, `profiles`, and `addresses` — remove inherited PUBLIC and anon privileges; restore only the authenticated privileges required by their RLS policies.
- `storage.buckets`, `storage.buckets_analytics`, and `storage.objects` — remove inherited anonymous and PUBLIC write privileges; keep authenticated administrator writes only on buckets and objects, protected by the existing `is_admin()` policies.

4. Security
- Anonymous clients cannot INSERT, UPDATE, or DELETE account, address, administrator, or storage records.
- Customer profile and address access remains authenticated and owner-scoped.
- Storage analytics is not writable through the Data API.

5. Important Notes
- No rows are changed or deleted.
- Public catalog SELECT access is unchanged.
*/

REVOKE ALL ON public.admin_users, public.profiles, public.addresses FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_users TO authenticated;
GRANT SELECT ON public.profiles TO authenticated;
GRANT UPDATE (full_name, phone) ON public.profiles TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.addresses TO authenticated;

REVOKE ALL ON storage.buckets, storage.buckets_analytics, storage.objects FROM PUBLIC, anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON storage.buckets, storage.objects TO authenticated;