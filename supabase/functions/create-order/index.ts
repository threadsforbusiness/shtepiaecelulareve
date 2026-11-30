import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, X-Client-Info, Apikey, Content-Type',
};

const SITE_URL = 'https://www.shtepiaecelulareve.al';

type CartOptionInput = { color: string; storage: string; condition: string };
type CartItemInput = { product_id: string; options: CartOptionInput; qty: number };
type CreateOrderInput = {
  items: CartItemInput[];
  delivery_method: 'delivery' | 'pickup';
  pickup_location_id: string | null;
  payment_method: 'cash' | 'iute';
  customer_name: string;
  phone: string;
  contact_email: string;
  shipping_address: Record<string, string>;
  note: string;
};

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return json({ error: 'Nuk jeni i kyçur.' }, 401);
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) {
      return json({ error: 'Sesioni është i pavlefshëm.' }, 401);
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const body = JSON.parse(await req.text()) as CreateOrderInput;

    // Validate input
    if (!body.items || !Array.isArray(body.items) || body.items.length === 0) {
      return json({ error: 'Shporta është bosh.' }, 400);
    }
    if (body.items.length > 50) {
      return json({ error: 'Shuma e artikujve është shumë e madhe.' }, 400);
    }
    if (!body.customer_name?.trim() || !body.phone?.trim() || !body.contact_email?.trim()) {
      return json({ error: 'Plotësoni të dhënat e kontaktit.' }, 400);
    }
    if (body.delivery_method !== 'delivery' && body.delivery_method !== 'pickup') {
      return json({ error: 'Mënyra e dërgesës është e pavlefshme.' }, 400);
    }
    if (body.payment_method !== 'cash') {
      return json({ error: 'Metoda e pagesës nuk është aktive.' }, 400);
    }
    if (body.delivery_method === 'delivery') {
      if (!body.shipping_address?.address_line?.trim() || !body.shipping_address?.city?.trim()) {
        return json({ error: 'Plotësoni adresën e dërgesës.' }, 400);
      }
    }
    if (body.delivery_method === 'pickup' && !body.pickup_location_id) {
      return json({ error: 'Zgjidhni pikën e marrjes.' }, 400);
    }

    // Validate pickup location if pickup
    if (body.delivery_method === 'pickup') {
      const { data: pickupLoc, error: pickupError } = await adminClient
        .from('pickup_locations')
        .select('id, active')
        .eq('id', body.pickup_location_id)
        .eq('active', true)
        .maybeSingle();
      if (pickupError || !pickupLoc) {
        return json({ error: 'Pika e marrjes nuk është e vlefshme.' }, 400);
      }
    }

    // Load settings (server-side source of truth for shipping fee)
    const { data: settings, error: settingsError } = await adminClient
      .from('store_settings')
      .select('shipping_fee, delivery_time_text, pickup_enabled')
      .eq('id', 1)
      .maybeSingle();
    if (settingsError || !settings) {
      return json({ error: 'Cilësimet e dyqanit nuk u ngarkuan.' }, 500);
    }
    if (body.delivery_method === 'pickup' && !settings.pickup_enabled) {
      return json({ error: 'Marrja në dyqan nuk është aktive.' }, 400);
    }

    // Load all products from server (never trust client prices)
    const productIds = body.items.map((i) => i.product_id);
    const { data: products, error: productsError } = await adminClient
      .from('store_products')
      .select('*')
      .in('id', productIds)
      .eq('is_active', true);

    if (productsError) {
      return json({ error: 'Produktet nuk u ngarkuan.' }, 500);
    }

    const productMap = new Map(products.map((p) => [p.id, p]));

    // Recompute prices server-side
    let subtotal = 0;
    const orderItems: Array<{
      product_id: string;
      sku: string;
      name: string;
      options: CartOptionInput;
      unit_price: number;
      qty: number;
      image_url: string;
      product_url: string;
    }> = [];

    for (const inputItem of body.items) {
      const product = productMap.get(inputItem.product_id);
      if (!product) {
        return json({ error: `Produkti nuk u gjet ose nuk është aktiv.` }, 400);
      }

      // Validate quantity
      if (!Number.isInteger(inputItem.qty) || inputItem.qty < 1 || inputItem.qty > 99) {
        return json({ error: `Sasia është e pavlefshme.` }, 400);
      }

      // Recompute variant price from server product data
      const storageAdj = product.storage_options?.find((s: { name: string; adjustment: number }) => s.name === inputItem.options.storage)?.adjustment ?? 0;
      const conditionAdj = product.conditions?.find((c: { name: string; adjustment: number }) => c.name === inputItem.options.condition)?.adjustment ?? 0;
      const unitPrice = Math.max(0, product.price + storageAdj + conditionAdj);

      subtotal += unitPrice * inputItem.qty;

      orderItems.push({
        product_id: product.id,
        sku: product.slug,
        name: product.name,
        options: inputItem.options,
        unit_price: unitPrice,
        qty: inputItem.qty,
        image_url: product.images?.[0] ?? '',
        product_url: `${SITE_URL}/product/${product.slug}`,
      });
    }

    const shippingFee = body.delivery_method === 'pickup' ? 0 : Number(settings.shipping_fee) || 0;
    const total = subtotal + shippingFee;

    // Create order
    const { data: order, error: orderError } = await adminClient
      .from('orders')
      .insert({
        user_id: user.id,
        status: 'new',
        delivery_method: body.delivery_method,
        pickup_location_id: body.delivery_method === 'pickup' ? body.pickup_location_id : null,
        payment_method: body.payment_method,
        payment_status: 'pending',
        subtotal,
        shipping_fee: shippingFee,
        total,
        currency: 'ALL',
        contact_email: body.contact_email.trim(),
        customer_name: body.customer_name.trim(),
        phone: body.phone.trim(),
        shipping_address: body.shipping_address || {},
        billing_address: body.shipping_address || {},
        note: body.note?.trim() || '',
        delivery_estimate: settings.delivery_time_text || '24 deri 48 orë',
      })
      .select()
      .single();

    if (orderError || !order) {
      return json({ error: 'Porosia nuk u krijua.' }, 500);
    }

    // Insert order items
    const itemsToInsert = orderItems.map((item) => ({ ...item, order_id: order.id }));
    const { error: itemsError } = await adminClient.from('order_items').insert(itemsToInsert);
    if (itemsError) {
      // Clean up orphan order
      await adminClient.from('orders').delete().eq('id', order.id);
      return json({ error: 'Artikujt e porosisë nuk u ruajtën.' }, 500);
    }

    // Insert first order event
    await adminClient.from('order_events').insert({
      order_id: order.id,
      type: 'created',
      from_status: null,
      to_status: 'new',
      note: 'Porosia u krijua nga klienti.',
    });

    // Clear server cart
    await adminClient.from('cart_items').delete().eq('user_id', user.id);

    return json({ id: order.id, order_number: order.order_number, total }, 200);
  } catch (err) {
    console.error('create-order error:', err);
    return json({ error: 'Diçka shkoi keq. Provoni përsëri.' }, 500);
  }
});

function json(data: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
