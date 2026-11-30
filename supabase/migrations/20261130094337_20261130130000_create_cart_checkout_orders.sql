/*
# Create cart, checkout, and order data

1. New Tables
- `cart_items` — authenticated users' saved product selections and quantities.
- `pickup_locations` — editable pickup shops copied from the existing store locations.
- `orders` — customer order header, delivery, payment, totals, and status.
- `order_items` — immutable product snapshots belonging to an order.
- `order_events` — order status history and internal notes.

2. New Columns and Settings
- `store_settings.shipping_fee` — delivery charge in ALL, default 300.
- `store_settings.delivery_time_text` — customer-facing delivery estimate.
- `store_settings.pickup_enabled` — enables free pickup.
- `store_settings.iute_enabled` — stores the future IutePay setting.
- `store_settings.iute_min` and `store_settings.iute_max` — future IutePay limits.

3. Security
- Customer cart and order reads are limited to the authenticated owner.
- Customers cannot insert or update orders directly; the create-order Edge Function uses the service role after server-side price validation.
- Admins identified by `is_admin()` can read and update all order data and manage pickup locations/settings.
- Public users may read active pickup locations and public checkout settings only through the intended SELECT policies.

4. Important Notes
- Prices are snapshots in order_items; the browser is never trusted for totals.
- Order numbers use the `order_number_seq` sequence and format `SC-000123`.
- Product URLs are stored as absolute URLs by the create-order function.
- Cart mutations use protected SECURITY DEFINER functions instead of direct customer table writes.
*/

ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS shipping_fee numeric NOT NULL DEFAULT 300;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS delivery_time_text text NOT NULL DEFAULT '24 deri 48 orë';
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS pickup_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS iute_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS iute_min numeric NOT NULL DEFAULT 20000;
ALTER TABLE public.store_settings ADD COLUMN IF NOT EXISTS iute_max numeric NOT NULL DEFAULT 600000;

CREATE TABLE IF NOT EXISTS public.pickup_locations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  address text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  hours text NOT NULL DEFAULT '',
  maps_url text NOT NULL DEFAULT '',
  sort_order integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.pickup_locations (name, address, phone, hours, maps_url, sort_order)
SELECT name, address, phone, 'Hënë–Shtunë, 09:00–20:00', maps_url, sort_order
FROM public.store_locations sl
WHERE NOT EXISTS (SELECT 1 FROM public.pickup_locations pl WHERE pl.name = sl.name);

CREATE SEQUENCE IF NOT EXISTS public.order_number_seq START WITH 123 INCREMENT BY 1;

CREATE TABLE IF NOT EXISTS public.cart_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  qty integer NOT NULL CHECK (qty > 0 AND qty <= 99),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, product_id, options)
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number text UNIQUE NOT NULL DEFAULT ('SC-' || lpad(nextval('public.order_number_seq')::text, 6, '0')),
  user_id uuid NOT NULL DEFAULT auth.uid() REFERENCES auth.users(id) ON DELETE RESTRICT,
  status text NOT NULL DEFAULT 'new' CHECK (status IN ('new','confirmed','processing','ready_or_shipped','completed','cancelled')),
  delivery_method text NOT NULL CHECK (delivery_method IN ('delivery','pickup')),
  pickup_location_id uuid REFERENCES public.pickup_locations(id) ON DELETE SET NULL,
  payment_method text NOT NULL CHECK (payment_method IN ('cash','iute')),
  payment_status text NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending','paid','failed','cancelled')),
  subtotal numeric NOT NULL CHECK (subtotal >= 0),
  shipping_fee numeric NOT NULL DEFAULT 0 CHECK (shipping_fee >= 0),
  total numeric NOT NULL CHECK (total >= 0),
  currency text NOT NULL DEFAULT 'ALL' CHECK (currency = 'ALL'),
  contact_email text NOT NULL,
  customer_name text NOT NULL,
  phone text NOT NULL,
  shipping_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  billing_address jsonb NOT NULL DEFAULT '{}'::jsonb,
  note text NOT NULL DEFAULT '',
  iute_session_id text,
  iute_status text,
  iute_loan_amount numeric,
  iute_last_checked_at timestamptz,
  delivery_estimate text NOT NULL DEFAULT '24 deri 48 orë',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.store_products(id) ON DELETE RESTRICT,
  sku text NOT NULL,
  name text NOT NULL,
  options jsonb NOT NULL DEFAULT '{}'::jsonb,
  unit_price numeric NOT NULL CHECK (unit_price >= 0),
  qty integer NOT NULL CHECK (qty > 0),
  image_url text NOT NULL DEFAULT '',
  product_url text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.order_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  type text NOT NULL,
  from_status text,
  to_status text,
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.pickup_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_events ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.cart_items, public.orders, public.order_items, public.order_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.cart_items TO authenticated;
GRANT SELECT ON public.orders, public.order_items, public.order_events TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pickup_locations TO authenticated;
GRANT SELECT ON public.pickup_locations TO anon;
GRANT SELECT ON public.store_settings TO anon, authenticated;
GRANT UPDATE (shipping_fee, delivery_time_text, pickup_enabled, iute_enabled, iute_min, iute_max) ON public.store_settings TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.order_number_seq TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cart_items, public.orders, public.order_items, public.order_events TO service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pickup_locations TO service_role;

DROP POLICY IF EXISTS "pickup locations public read" ON public.pickup_locations;
CREATE POLICY "pickup locations public read" ON public.pickup_locations FOR SELECT TO anon, authenticated USING (active = true OR public.is_admin());
DROP POLICY IF EXISTS "pickup locations admin insert" ON public.pickup_locations;
CREATE POLICY "pickup locations admin insert" ON public.pickup_locations FOR INSERT TO authenticated WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "pickup locations admin update" ON public.pickup_locations;
CREATE POLICY "pickup locations admin update" ON public.pickup_locations FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "pickup locations admin delete" ON public.pickup_locations;
CREATE POLICY "pickup locations admin delete" ON public.pickup_locations FOR DELETE TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "cart items owner read" ON public.cart_items;
CREATE POLICY "cart items owner read" ON public.cart_items FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS "orders owner read or admin" ON public.orders;
CREATE POLICY "orders owner read or admin" ON public.orders FOR SELECT TO authenticated USING (user_id = auth.uid() OR public.is_admin());
DROP POLICY IF EXISTS "orders admin update" ON public.orders;
CREATE POLICY "orders admin update" ON public.orders FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());
DROP POLICY IF EXISTS "order items owner read or admin" ON public.order_items;
CREATE POLICY "order items owner read or admin" ON public.order_items FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders WHERE orders.id = order_items.order_id AND (orders.user_id = auth.uid() OR public.is_admin())));
DROP POLICY IF EXISTS "order events owner read or admin" ON public.order_events;
CREATE POLICY "order events owner read or admin" ON public.order_events FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.orders WHERE orders.id = order_events.order_id AND (orders.user_id = auth.uid() OR public.is_admin())));
DROP POLICY IF EXISTS "order events admin insert" ON public.order_events;
CREATE POLICY "order events admin insert" ON public.order_events FOR INSERT TO authenticated WITH CHECK (public.is_admin());

CREATE OR REPLACE FUNCTION public.upsert_cart_item(p_product_id uuid, p_options jsonb, p_qty integer)
RETURNS public.cart_items
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE result public.cart_items;
BEGIN
  IF auth.uid() IS NULL OR p_qty < 1 OR p_qty > 99 THEN RAISE EXCEPTION 'Invalid cart item'; END IF;
  INSERT INTO public.cart_items (user_id, product_id, options, qty)
  VALUES (auth.uid(), p_product_id, p_options, p_qty)
  ON CONFLICT (user_id, product_id, options) DO UPDATE SET qty = EXCLUDED.qty, updated_at = now()
  RETURNING * INTO result;
  RETURN result;
END;
$$;

CREATE OR REPLACE FUNCTION public.remove_cart_item(p_id uuid)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ DELETE FROM public.cart_items WHERE id = p_id AND user_id = auth.uid(); $$;

CREATE OR REPLACE FUNCTION public.clear_cart_items()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$ DELETE FROM public.cart_items WHERE user_id = auth.uid(); $$;

REVOKE ALL ON FUNCTION public.upsert_cart_item(uuid, jsonb, integer), public.remove_cart_item(uuid), public.clear_cart_items() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.upsert_cart_item(uuid, jsonb, integer), public.remove_cart_item(uuid), public.clear_cart_items() TO authenticated, service_role;