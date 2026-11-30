/*
# Fix public checkout read policies

1. Purpose
- Make the public checkout settings and active pickup locations readable by visitors.
- Keep admin-only management permissions unchanged.

2. Tables and data exposed
- `store_settings`: visitors can read the existing public checkout configuration row, including shipping and pickup display settings.
- `pickup_locations`: visitors can read active pickup locations only.

3. Security
- Remove the previous combined pickup read policy because its `is_admin()` branch could be evaluated for the anon role.
- Add separate policies so anon access never calls an authenticated-only admin function.
- Keep authenticated admin access available for active and inactive pickup locations.
- No write permissions are added or changed.

4. Idempotency
- Existing policies are dropped before recreation so this migration can be safely applied again.
*/

GRANT SELECT ON public.store_settings TO anon, authenticated;
GRANT SELECT ON public.pickup_locations TO anon, authenticated;

DROP POLICY IF EXISTS "public read store settings" ON public.store_settings;
CREATE POLICY "public read store settings"
ON public.store_settings FOR SELECT
TO anon, authenticated
USING (true);

DROP POLICY IF EXISTS "pickup locations public read" ON public.pickup_locations;
DROP POLICY IF EXISTS "pickup locations anon read active" ON public.pickup_locations;
DROP POLICY IF EXISTS "pickup locations authenticated read" ON public.pickup_locations;

CREATE POLICY "pickup locations anon read active"
ON public.pickup_locations FOR SELECT
TO anon
USING (active = true);

CREATE POLICY "pickup locations authenticated read"
ON public.pickup_locations FOR SELECT
TO authenticated
USING (active = true OR is_admin());