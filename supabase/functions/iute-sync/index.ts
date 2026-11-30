import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, X-Client-Info, Apikey, Content-Type',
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

async function checkOrderStatus(orderId: string): Promise<{ status: string; loanAmount?: number } | null> {
  const base = getIuteBase();
  const adminKey = Deno.env.get('IUTE_ADMIN_KEY') ?? '';
  if (!adminKey) return null;

  const headers = { 'x-iute-admin-key': adminKey, 'Content-Type': 'application/json' };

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

    // Check for admin auth (manual trigger)
    const authHeader = req.headers.get('Authorization');
    let isManualAdminCall = false;
    let targetOrderId: string | null = null;

    if (authHeader) {
      const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';
      const userClient = createClient(supabaseUrl, anonKey, {
        auth: { persistSession: false },
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user } } = await userClient.auth.getUser();
      if (user) {
        const { data: profile } = await adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle();
        if (profile?.role === 'admin') {
          isManualAdminCall = true;
          const url = new URL(req.url);
          targetOrderId = url.searchParams.get('order_number');
        }
      }
    }

    let syncedCount = 0;

    if (isManualAdminCall && targetOrderId) {
      // Manual sync for a single order
      const { data: order } = await adminClient
        .from('orders').select('*').eq('order_number', targetOrderId).maybeSingle();
      if (!order) return json({ error: 'Porosia nuk u gjet.' }, 404);

      const statusResult = await checkOrderStatus(order.order_number);
      if (!statusResult) return json({ error: 'Nuk u arrit IUTE API.' }, 502 );

      const iuteStatus = String(statusResult.status).toUpperCase();
      const updateData: Record<string, unknown> = {
        iute_status: iuteStatus,
        iute_last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      if (statusResult.loanAmount != null) updateData.iute_loan_amount = statusResult.loanAmount;

      if (iuteStatus === 'PAID' && order.payment_status !== 'paid') {
        updateData.payment_status = 'paid';
        updateData.status = 'confirmed';
        await adminClient.from('order_events').insert({
          order_id: order.id, type: 'iute_sync', from_status: order.status, to_status: 'confirmed',
          note: 'Pagesa u konfirmua nga sinkronizimi IUTE (PAID).',
        });
      } else if (iuteStatus === 'CANCELLED' && order.payment_status !== 'cancelled') {
        updateData.payment_status = 'cancelled';
        updateData.status = 'cancelled';
        await adminClient.from('order_events').insert({
          order_id: order.id, type: 'iute_sync', from_status: order.status, to_status: 'cancelled',
          note: 'Pagesa u anulua nga sinkronizimi IUTE (CANCELLED).',
        });
      }

      await adminClient.from('orders').update(updateData).eq('id', order.id);
      await adminClient.from('store_settings').update({ last_sync_at: new Date().toISOString() }).eq('id', 1);

      return json({ order_number: order.order_number, iute_status: iuteStatus, synced: true }, 200);
    }

    // Scheduled poll: pending iute orders older than 2 min, younger than 30 days
    const twoMinAgo = new Date(Date.now() - 2 * 60 * 1000).toISOString();
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();

    const { data: pendingOrders } = await adminClient
      .from('orders')
      .select('id, order_number, status, payment_status')
      .eq('payment_method', 'iute')
      .eq('payment_status', 'pending')
      .lt('created_at', twoMinAgo)
      .gt('created_at', thirtyDaysAgo)
      .limit(50);

    for (const order of pendingOrders || []) {
      const statusResult = await checkOrderStatus(order.order_number);
      if (!statusResult) continue;

      const iuteStatus = String(statusResult.status).toUpperCase();
      const updateData: Record<string, unknown> = {
        iute_status: iuteStatus,
        iute_last_checked_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };

      if (statusResult.loanAmount != null) updateData.iute_loan_amount = statusResult.loanAmount;

      if (iuteStatus === 'PAID') {
        updateData.payment_status = 'paid';
        updateData.status = 'confirmed';
        await adminClient.from('order_events').insert({
          order_id: order.id, type: 'iute_sync', from_status: order.status, to_status: 'confirmed',
          note: 'Pagesa u konfirmua nga sinkronizimi IUTE (PAID).',
        });
      } else if (iuteStatus === 'CANCELLED') {
        updateData.payment_status = 'cancelled';
        updateData.status = 'cancelled';
        await adminClient.from('order_events').insert({
          order_id: order.id, type: 'iute_sync', from_status: order.status, to_status: 'cancelled',
          note: 'Pagesa u anulua nga sinkronizimi IUTE (CANCELLED).',
        });
      }

      await adminClient.from('orders').update(updateData).eq('id', order.id);
      syncedCount++;
    }

    await adminClient.from('store_settings').update({ last_sync_at: new Date().toISOString() }).eq('id', 1);

    return json({ synced: syncedCount, time: new Date().toISOString() }, 200);
  } catch (err) {
    console.error('iute-sync error:', err);
    return json({ error: 'Diçka shkoi keq.' }, 500);
  }
});
