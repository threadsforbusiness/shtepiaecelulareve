import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, x-iute-timestamp, x-iute-signature',
};

function json(data: Record<string, unknown>, status: number): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function getIuteBase(): string {
  const env = Deno.env.get('IUTE_ENV') ?? 'live';
  return env === 'staging' ? 'https://ecom-stage.iutecredit.al' : 'https://ecom.iutecredit.al';
}

let publicKeyCache: { key: string; ts: number } | null = null;

async function getPublicKey(): Promise<string | null> {
  if (publicKeyCache && Date.now() - publicKeyCache.ts < 3600_000) return publicKeyCache.key;
  try {
    const base = getIuteBase();
    const res = await fetch(`${base}/public-key.pem`);
    if (!res.ok) return null;
    const key = await res.text();
    publicKeyCache = { key, ts: Date.now() };
    return key;
  } catch {
    return null;
  }
}

async function verifySignature(rawBody: string, timestamp: string, signatureB64: string): Promise<boolean> {
  const pem = await getPublicKey();
  if (!pem) return false;

  try {
    const pemBody = pem.replace(/-----BEGIN PUBLIC KEY-----/, '').replace(/-----END PUBLIC KEY-----/, '').replace(/\s/g, '');
    const keyBytes = Uint8Array.from(atob(pemBody), (c) => c.charCodeAt(0));

    const cryptoKey = await crypto.subtle.importKey(
      'spki', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify'],
    );

    const data = new TextEncoder().encode(rawBody + timestamp);
    const sigBytes = Uint8Array.from(atob(signatureB64), (c) => c.charCodeAt(0));

    return await crypto.subtle.verify('RSASSA-PKCS1-v1_5', cryptoKey, sigBytes, data);
  } catch {
    return false;
  }
}

async function checkOrderStatus(orderId: string): Promise<{ status: string; loanAmount?: number } | null> {
  const base = getIuteBase();
  const adminKey = Deno.env.get('IUTE_ADMIN_KEY') ?? '';
  if (!adminKey) return null;

  const headers = { 'x-iute-admin-key': adminKey, 'Content-Type': 'application/json' };

  // Try eshop-order-status first, then loan-application-status
  for (const path of ['/api/v1/eshop/management/eshop-order-status', '/api/v1/eshop/management/loan-application-status']) {
    try {
      const res = await fetch(`${base}${path}?orderId=${encodeURIComponent(orderId)}`, { headers });
      if (res.ok) {
        const data = await res.json();
        return { status: data.status || data.orderStatus || 'UNKNOWN', loanAmount: data.loanAmount };
      }
      if (res.status !== 404) continue;
    } catch {
      continue;
    }
  }
  return null;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    const rawBody = await req.text();
    const timestamp = req.headers.get('x-iute-timestamp') ?? '';
    const signature = req.headers.get('x-iute-signature') ?? '';

    // Verify signature
    if (!timestamp || !signature) {
      return json({ error: 'Mungon firma ose timestamp.' }, 401);
    }

    const valid = await verifySignature(rawBody, timestamp, signature);
    if (!valid) {
      return json({ error: 'Firma është e pavlefshme.' }, 401);
    }

    const body = JSON.parse(rawBody);
    const orderId = body.orderId;

    if (!orderId) {
      return json({ error: 'Mungon orderId.' }, 400);
    }

    // Find the order
    const { data: order } = await adminClient
      .from('orders').select('*').eq('order_number', orderId).maybeSingle();

    if (!order) {
      return json({ error: 'Porosia nuk u gjet.' }, 404);
    }

    // NEVER decide from the body or URL param — always check the API
    const statusResult = await checkOrderStatus(orderId);
    if (!statusResult) {
      // Can't reach API — acknowledge but don't change anything
      return json({ received: true, status: 'unknown' }, 200);
    }

    const iuteStatus = String(statusResult.status).toUpperCase();
    let newPaymentStatus = order.payment_status;
    let newOrderStatus = order.status;
    let note = `Webhook IUTE: ${iuteStatus}`;

    if (iuteStatus === 'PAID') {
      newPaymentStatus = 'paid';
      newOrderStatus = 'confirmed';
      note = 'Pagesa u konfirmua nga IUTE (PAID).';
    } else if (iuteStatus === 'CANCELLED') {
      newPaymentStatus = 'cancelled';
      newOrderStatus = 'cancelled';
      note = 'Pagesa u anulua nga IUTE (CANCELLED).';
    }
    // PENDING, IN_PROGRESS, SIGNED only update iute_status

    const updateData: Record<string, unknown> = {
      iute_status: iuteStatus,
      iute_last_checked_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    if (statusResult.loanAmount != null) {
      updateData.iute_loan_amount = statusResult.loanAmount;
    }

    if (newPaymentStatus !== order.payment_status) {
      updateData.payment_status = newPaymentStatus;
    }
    if (newOrderStatus !== order.status) {
      updateData.status = newOrderStatus;
    }

    await adminClient.from('orders').update(updateData).eq('id', order.id);

    // Write order event for every change
    await adminClient.from('order_events').insert({
      order_id: order.id,
      type: 'iute_webhook',
      from_status: order.status,
      to_status: newOrderStatus,
      note,
    });

    // Update last_webhook_at in settings
    await adminClient.from('store_settings').update({ last_webhook_at: new Date().toISOString() }).eq('id', 1);

    return json({ received: true, status: iuteStatus }, 200);
  } catch (err) {
    console.error('iute-webhook error:', err);
    return json({ error: 'Diçka shkoi keq.' }, 500);
  }
});
