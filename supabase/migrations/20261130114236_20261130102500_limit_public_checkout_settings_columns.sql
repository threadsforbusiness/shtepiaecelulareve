/*
# Limit public checkout settings columns

1. Purpose
- Keep the public checkout readable for visitors while exposing only the settings needed to choose delivery or pickup.

2. Public columns
- `id`
- `pickup_enabled`
- `shipping_fee`
- `delivery_time_text`
- `iute_enabled`
- `iute_admin_only`
- `iute_min`
- `iute_max`

3. Security
- Remove broad SELECT access for the anon role on `store_settings`.
- Grant anon SELECT only on the checkout-safe columns listed above.
- Authenticated admin access remains unchanged.

4. Idempotency
- The revoke and grant statements can be safely re-run.
*/

REVOKE SELECT ON public.store_settings FROM anon;
GRANT SELECT (id, pickup_enabled, shipping_fee, delivery_time_text, iute_enabled, iute_admin_only, iute_min, iute_max)
ON public.store_settings TO anon;