import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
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

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Nuk jeni i kyçur.' }, 403);

    const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

    const userClient = createClient(supabaseUrl, anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'Nuk jeni i kyçur.' }, 403);

    const adminClient = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

    // Check is_admin
    const { data: profile } = await adminClient.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (profile?.role !== 'admin') return json({ error: 'Nuk jeni administrator.' }, 403);

    const base = getIuteBase();
    const adminKey = Deno.env.get('IUTE_ADMIN_KEY') ?? '';
    const sigEnabled = Deno.env.get('IUTE_SIGNATURE_ENABLED') === 'true';

    // Check can_reach_base: GET {base}/public-key.pem
    let canReachBase = false;
    try {
      const res = await fetch(`${base}/public-key.pem`);
      canReachBase = res.status === 200;
    } catch {
      canReachBase = false;
    }

    // Check admin_key_valid: GET {base}/api/v1/eshop/management/loan-product
    let adminKeyValidStatus = 0;
    if (adminKey) {
      try {
        const res = await fetch(`${base}/api/v1/eshop/management/loan-product`, {
          headers: { 'x-iute-admin-key': adminKey },
        });
        adminKeyValidStatus = res.status;
      } catch {
        adminKeyValidStatus = 0;
      }
    }

    // Get last_webhook_at and last_sync_at
    const { data: settings } = await adminClient
      .from('store_settings').select('last_webhook_at, last_sync_at').eq('id', 1).maybeSingle();

    const webhookUrl = `${supabaseUrl}/functions/v1/iute-webhook`;

    return json({
      iute_env: Deno.env.get('IUTE_ENV') ?? 'live',
      base_url: base,
      has_admin_key: Boolean(adminKey),
      can_reach_base: canReachBase,
      admin_key_valid_status: adminKeyValidStatus,
      admin_key_valid: adminKeyValidStatus === 200,
      webhook_url: webhookUrl,
      last_webhook_at: settings?.last_webhook_at ?? null,
      last_sync_at: settings?.last_sync_at ?? null,
      signature_enabled: sigEnabled,
    }, 200);
  } catch (err) {
    console.error('iute-health error:', err);
    return json({ error: 'Diçka shkoi keq.' }, 500);
  }
});
