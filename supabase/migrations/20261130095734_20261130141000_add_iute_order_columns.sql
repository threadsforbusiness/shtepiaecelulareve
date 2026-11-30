/*
# Add IutePay tracking columns to orders

1. New Columns on orders
- `iute_status` (text, nullable) — current IUTE status string (PENDING, PAID, CANCELLED, IN_PROGRESS, SIGNED).
- `iute_loan_amount` (numeric, nullable) — loan amount returned by IUTE.
- `iute_session_id` (text, nullable) — IUTE session identifier if available.
- `iute_last_checked_at` (timestamptz, nullable) — last time the status was checked via API.

2. Security
- These columns are only updated by edge functions using the service role (bypasses RLS).
- The existing owner-read SELECT policy already covers all columns, so customers can see their iute_status.
- No new client-side UPDATE grants are added; the admin update policy already covers all columns.
*/

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS iute_status text,
  ADD COLUMN IF NOT EXISTS iute_loan_amount numeric,
  ADD COLUMN IF NOT EXISTS iute_session_id text,
  ADD COLUMN IF NOT EXISTS iute_last_checked_at timestamptz;