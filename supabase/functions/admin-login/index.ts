import { createClient } from 'npm:@supabase/supabase-js@2.57.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, X-Client-Info, Apikey, Content-Type',
};

const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const adminClient = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

function response(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function getClientIp(request: Request) {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || request.headers.get('x-real-ip')
    || 'unknown';
}

function minutesRemaining(windowStartedAt: string) {
  const elapsed = Date.now() - new Date(windowStartedAt).getTime();
  return Math.max(1, Math.ceil((10 * 60 * 1000 - elapsed) / 60000));
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (request.method !== 'POST') return response({ error: 'Method not allowed' }, 405);

  try {
    const input = await request.json();
    const username = typeof input?.username === 'string' ? input.username.trim() : '';
    const password = typeof input?.password === 'string' ? input.password : '';
    const usernameKey = username.toLowerCase();
    const ipAddress = getClientIp(request);

    if (!username || !password || username.length > 254 || password.length > 256) {
      return response({ error: 'Përdoruesi ose fjalëkalimi i gabuar' }, 401);
    }

    const { data: attempt } = await adminClient
      .from('admin_login_failures')
      .select('failed_count, window_started_at')
      .eq('ip_address', ipAddress)
      .eq('username_key', usernameKey)
      .maybeSingle();

    if (attempt && attempt.failed_count >= 5 && Date.now() - new Date(attempt.window_started_at).getTime() < 10 * 60 * 1000) {
      return response({ error: `Shumë përpjekje. Provo përsëri pas ${minutesRemaining(attempt.window_started_at)} minutash.` }, 429);
    }

    let email = username;
    let expectedUserId: string | null = null;

    if (!username.includes('@')) {
      const { data: adminUser } = await adminClient
        .from('admin_users')
        .select('user_id')
        .ilike('username', username)
        .maybeSingle();

      if (adminUser) {
        expectedUserId = adminUser.user_id;
        const { data: authUser } = await adminClient.auth.admin.getUserById(adminUser.user_id);
        email = authUser.user?.email ?? '';
      }
    }

    const { data: authResult } = await adminClient.auth.signInWithPassword({ email, password });
    const signedInUserId = authResult?.user?.id ?? null;
    const isAdmin = Boolean(signedInUserId && (!expectedUserId || signedInUserId === expectedUserId) && (await adminClient.from('admin_users').select('user_id').eq('user_id', signedInUserId).maybeSingle()).data);

    if (!authResult.session) {
      await adminClient.rpc('record_admin_login_failure', { p_ip_address: ipAddress, p_username_key: usernameKey });
      return response({ error: 'Përdoruesi ose fjalëkalimi i gabuar' }, 401);
    }

    if (!isAdmin) {
      await adminClient.rpc('record_admin_login_failure', { p_ip_address: ipAddress, p_username_key: usernameKey });
      return response({ error: 'Nuk keni akses në panel' }, 403);
    }

    await adminClient.rpc('reset_admin_login_failures', { p_ip_address: ipAddress, p_username_key: usernameKey });
    return response({ session: authResult.session });
  } catch (error) {
    console.error('admin login failed', error);
    return response({ error: 'Gabim i serverit. Provo përsëri.' }, 500);
  }
});
