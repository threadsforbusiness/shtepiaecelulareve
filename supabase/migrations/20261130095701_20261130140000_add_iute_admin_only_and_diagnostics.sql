/*
# Add IutePay admin-only toggle and diagnostics timestamps

1. New Columns on store_settings
- `iute_admin_only` (boolean, default true) — when ON, IutePay at checkout is only offered to logged-in admins for safe live testing.
- `last_webhook_at` (timestamptz, nullable) — last time the iute-webhook function processed a signed callback.
- `last_sync_at` (timestamptz, nullable) — last time the iute-sync polling function ran.

2. Security
- Adds `iute_admin_only` to the existing column-restricted UPDATE grant on store_settings so admins can toggle it from the settings UI.
- `last_webhook_at` and `last_sync_at` are updated only by edge functions using the service role (bypasses RLS), so no client grant is needed.
*/

ALTER TABLE public.store_settings
  ADD COLUMN IF NOT EXISTS iute_admin_only boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS last_webhook_at timestamptz,
  ADD COLUMN IF NOT EXISTS last_sync_at timestamptz;

REVOKE UPDATE (shipping_fee, delivery_time_text, pickup_enabled, iute_enabled, iute_min, iute_max) ON public.store_settings FROM authenticated;
GRANT UPDATE (shipping_fee, delivery_time_text, pickup_enabled, iute_enabled, iute_min, iute_max, iute_admin_only) ON public.store_settings TO authenticated;