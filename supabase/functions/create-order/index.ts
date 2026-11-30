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
  reopen_iute?: boolean;
  order_number?: string;
};

function json(data: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function splitName(fullName: string): { first: string; last: string } {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length >= 2) {
    return { first: parts[0], last: parts.slice(1).join(' ') };
  }
  return { first: parts[0] || 'Klient', last: '' };
}

function toAlbanianPhone(phone: string): string {
  let cleaned = phone.replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+355')) return cleaned;
  if (cleaned.startsWith('355')) return '+' + cleaned;
  if (cleaned.startsWith('0')) return '+355' + cleaned.slice(1);
  if (cleaned.startsWith('6') || cleaned.startsWith('68') || cleaned.startsWith('69')) return '+355' + cleaned;
  return '+355' + cleaned;
}

function buildItemDisplayName(name: string, options: CartOptionInput): string {
  const parts: string[] = [name];
  if (options.color && options.color !== '—') parts.push(`Ngjyra: ${options.color}`);
  if (options.storage && options.storage !== '—') parts.push(`Memoria: ${options.storage}`);
  if (options.condition && options.condition !== '—') parts.push(`Cilësia: ${options.condition}`);
  return parts.join(' - ');
}

async function computeSignature(payload: string, adminKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const keyData = encoder.encode(adminKey);
  const msgData = encoder.encode(payload);
  const cryptoKey = await crypto.subtle.importKey('raw', keyData, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, msgData);
  return btoa(String.fromCharCode(...new Uint8Array(sig)));
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Nuk jeni i kyçur.' }, 401);

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: userError } = await userClient.auth.getUser();
    if (userError || !user) return json({ error: 'Sesioni është i pavlefshëm.' }, 401);

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });

    const body = JSON.parse(await req.text()) as CreateOrderInput;

    // Handle reopen_iute: build a fresh IUTE payload from an existing order
    if (body.reopen_iute && body.order_number) {
      const { data: existingOrder } = await adminClient
        .from('orders').select('*').eq('order_number', body.order_number).eq('user_id', user.id).maybeSingle();
      if (!existingOrder) return json({ error: 'Porosia nuk u gjet.' }, 404);
      if (existingOrder.payment_method !== 'iute' || existingOrder.payment_status !== 'pending')
        return json({ error: 'Kjo porosi nuk mund të rihapet me iute.' }, 400);

      const { data: existingItems } = await adminClient
        .from('order_items').select('*').eq('order_id', existingOrder.id).order('created_at', { ascending: true });

      const functionsUrl = `${supabaseUrl}/functions/v1/iute-webhook`;
      const { first, last } = splitName(existingOrder.customer_name);
      const phoneFmt = toAlbanianPhone(existingOrder.phone);
      const addr = (existingOrder.shipping_address as Record<string, string>) || {};

      const iuteItems = (existingItems || []).map((item: any) => ({
        displayName: buildItemDisplayName(item.name, item.options),
        sku: item.sku,
        unitPrice: item.unit_price,
        qty: item.qty,
        itemImageUrl: item.image_url?.startsWith('http') ? item.image_url : `${SITE_URL}${item.image_url || ''}`,
        itemUrl: item.product_url,
      }));

      const iutePayload: Record<string, unknown> = {
        merchant: {
          name: 'Shtëpia e Celulareve',
          userConfirmationUrl: `${functionsUrl}?e=paid`,
          userCancelUrl: `${functionsUrl}?e=cancelled`,
          userConfirmationUrlAction: 'POST',
        },
        shipping: {
          name: { first, last },
          address: { line1: addr.address_line || '', city: addr.city || '', state: addr.city || '', zipcode: '1001', country: 'alb' },
          phoneNumber: phoneFmt,
          email: existingOrder.contact_email,
        },
        billing: {
          name: { first, last },
          address: { line1: addr.address_line || '', city: addr.city || '', state: addr.city || '', zipcode: '1001', country: 'alb' },
          phoneNumber: phoneFmt,
          email: existingOrder.contact_email,
        },
        items: iuteItems,
        orderId: existingOrder.order_number,
        currency: 'ALL',
        shippingAmount: existingOrder.shipping_fee,
        taxAmount: 0,
        subtotal: existingOrder.subtotal,
        total: existingOrder.total,
        metadata: { mode: 'modal' },
      };

      const sigEnabled = Deno.env.get('IUTE_SIGNATURE_ENABLED') === 'true';
      const adminKey = Deno.env.get('IUTE_ADMIN_KEY') ?? '';
      if (sigEnabled && adminKey) {
        const signatureTimestamp = Math.floor(Date.now() / 1000).toString();
        const itemsStr = iuteItems.map((i: any) => `{"a":"${i.unitPrice}","b":"${i.qty}"}`).join(',');
        const sigPayload = `{"a":"${existingOrder.total}","b":"${existingOrder.order_number}","c":"${signatureTimestamp}","d":[${itemsStr}]}`;
        const signature = await computeSignature(sigPayload, adminKey);
        iutePayload.signature = signature;
        iutePayload.signatureTimestamp = signatureTimestamp;
      }

      return json({ order_number: existingOrder.order_number, iute_payload: iutePayload }, 200);
    }

    if (!body.items?.length) return json({ error: 'Shporta është bosh.' }, 400);
    if (body.items.length > 50) return json({ error: 'Shuma e artikujve është shumë e madhe.' }, 400);
    if (!body.customer_name?.trim() || !body.phone?.trim() || !body.contact_email?.trim())
      return json({ error: 'Plotësoni të dhënat e kontaktit.' }, 400);
    if (body.delivery_method !== 'delivery' && body.delivery_method !== 'pickup')
      return json({ error: 'Mënyra e dërgesës është e pavlefshme.' }, 400);
    if (body.payment_method !== 'cash' && body.payment_method !== 'iute')
      return json({ error: 'Metoda e pagesës nuk është aktive.' }, 400);
    if (body.delivery_method === 'delivery' && (!body.shipping_address?.address_line?.trim() || !body.shipping_address?.city?.trim()))
      return json({ error: 'Plotësoni adresën e dërgesës.' }, 400);
    if (body.delivery_method === 'pickup' && !body.pickup_location_id)
      return json({ error: 'Zgjidhni pikën e marrjes.' }, 400);

    if (body.delivery_method === 'pickup') {
      const { data: pickupLoc, error: pickupError } = await adminClient
        .from('pickup_locations').select('id, active').eq('id', body.pickup_location_id).eq('active', true).maybeSingle();
      if (pickupError || !pickupLoc) return json({ error: 'Pika e marrjes nuk është e vlefshme.' }, 400);
    }

    const { data: settings, error: settingsError } = await adminClient
      .from('store_settings')
      .select('shipping_fee, delivery_time_text, pickup_enabled')
      .eq('id', 1).maybeSingle();
    if (settingsError || !settings) return json({ error: 'Cilësimet e dyqanit nuk u ngarkuan.' }, 500);
    if (body.delivery_method === 'pickup' && !settings.pickup_enabled)
      return json({ error: 'Marrja në dyqan nuk është aktive.' }, 400);

    const productIds = body.items.map((i) => i.product_id);
    const { data: products, error: productsError } = await adminClient
      .from('store_products').select('*').in('id', productIds).eq('is_active', true);
    if (productsError) return json({ error: 'Produktet nuk u ngarkuan.' }, 500);

    const productMap = new Map(products.map((p) => [p.id, p]));

    let subtotal = 0;
    const orderItems: Array<{
      product_id: string; sku: string; name: string; options: CartOptionInput;
      unit_price: number; qty: number; image_url: string; product_url: string;
    }> = [];

    for (const inputItem of body.items) {
      const product = productMap.get(inputItem.product_id);
      if (!product) return json({ error: 'Produkti nuk u gjet ose nuk është aktiv.' }, 400);
      if (!Number.isInteger(inputItem.qty) || inputItem.qty < 1 || inputItem.qty > 99)
        return json({ error: 'Sasia është e pavlefshme.' }, 400);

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

    const orderInsert: Record<string, unknown> = {
      user_id: user.id,
      status: 'new',
      delivery_method: body.delivery_method,
      pickup_location_id: body.delivery_method === 'pickup' ? body.pickup_location_id : null,
      payment_method: body.payment_method,
      payment_status: 'pending',
      subtotal, shipping_fee: shippingFee, total, currency: 'ALL',
      contact_email: body.contact_email.trim(),
      customer_name: body.customer_name.trim(),
      phone: body.phone.trim(),
      shipping_address: body.shipping_address || {},
      billing_address: body.shipping_address || {},
      note: body.note?.trim() || '',
      delivery_estimate: settings.delivery_time_text || '24 deri 48 orë',
    };

    if (body.payment_method === 'iute') {
      orderInsert.iute_status = 'PENDING';
    }

    const { data: order, error: orderError } = await adminClient
      .from('orders').insert(orderInsert).select().single();
    if (orderError || !order) return json({ error: 'Porosia nuk u krijua.' }, 500);

    const itemsToInsert = orderItems.map((item) => ({ ...item, order_id: order.id }));
    const { error: itemsError } = await adminClient.from('order_items').insert(itemsToInsert);
    if (itemsError) {
      await adminClient.from('orders').delete().eq('id', order.id);
      return json({ error: 'Artikujt e porosisë nuk u ruajtën.' }, 500);
    }

    await adminClient.from('order_events').insert({
      order_id: order.id, type: 'created', from_status: null, to_status: 'new',
      note: body.payment_method === 'iute' ? 'Porosia u krijua me IutePay (në pritje).' : 'Porosia u krijua nga klienti.',
    });

    await adminClient.from('cart_items').delete().eq('user_id', user.id);

    // For iute orders, build and return the IUTE checkout payload from server data
    if (body.payment_method === 'iute') {
      const functionsUrl = `${supabaseUrl}/functions/v1/iute-webhook`;
      const { first, last } = splitName(body.customer_name);
      const phoneFmt = toAlbanianPhone(body.phone);
      const addr = body.shipping_address || {};

      const iuteItems = orderItems.map((item) => ({
        displayName: buildItemDisplayName(item.name, item.options),
        sku: item.sku,
        unitPrice: item.unit_price,
        qty: item.qty,
        itemImageUrl: item.image_url.startsWith('http') ? item.image_url : `${SITE_URL}${item.image_url}`,
        itemUrl: item.product_url,
      }));

      const iutePayload: Record<string, unknown> = {
        merchant: {
          name: 'Shtëpia e Celulareve',
          userConfirmationUrl: `${functionsUrl}?e=paid`,
          userCancelUrl: `${functionsUrl}?e=cancelled`,
          userConfirmationUrlAction: 'POST',
        },
        shipping: {
          name: { first, last },
          address: { line1: addr.address_line || '', city: addr.city || '', state: addr.city || '', zipcode: '1001', country: 'alb' },
          phoneNumber: phoneFmt,
          email: body.contact_email.trim(),
        },
        billing: {
          name: { first, last },
          address: { line1: addr.address_line || '', city: addr.city || '', state: addr.city || '', zipcode: '1001', country: 'alb' },
          phoneNumber: phoneFmt,
          email: body.contact_email.trim(),
        },
        items: iuteItems,
        orderId: order.order_number,
        currency: 'ALL',
        shippingAmount: shippingFee,
        taxAmount: 0,
        subtotal,
        total,
        metadata: { mode: 'modal' },
      };

      // Optional signature
      const sigEnabled = Deno.env.get('IUTE_SIGNATURE_ENABLED') === 'true';
      const adminKey = Deno.env.get('IUTE_ADMIN_KEY') ?? '';
      if (sigEnabled && adminKey) {
        const signatureTimestamp = Math.floor(Date.now() / 1000).toString();
        const itemsStr = iuteItems.map((i) => `{"a":"${i.unitPrice}","b":"${i.qty}"}`).join(',');
        const sigPayload = `{"a":"${total}","b":"${order.order_number}","c":"${signatureTimestamp}","d":[${itemsStr}]}`;
        const signature = await computeSignature(sigPayload, adminKey);
        iutePayload.signature = signature;
        iutePayload.signatureTimestamp = signatureTimestamp;
      }

      return json({ id: order.id, order_number: order.order_number, total, iute_payload: iutePayload }, 200);
    }

    return json({ id: order.id, order_number: order.order_number, total }, 200);
  } catch (err) {
    console.error('create-order error:', err);
    return json({ error: 'Diçka shkoi keq. Provoni përsëri.' }, 500);
  }
});
