import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabase';

export async function checkIsAdmin(): Promise<boolean> {
  const { data, error } = await supabase.rpc('is_admin');
  return !error && data === true;
}

export async function getAdminSession(username: string, password: string) {
  const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/admin-login`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ username, password }),
  });

  let body: { session?: Session; error?: string } = {};
  try {
    body = await response.json();
  } catch {
    throw new Error('network');
  }

  if (!response.ok) {
    const error = new Error(body.error || 'server');
    error.name = response.status === 429 ? 'rate-limit' : response.status === 403 ? 'not-admin' : response.status >= 500 ? 'server' : 'credentials';
    throw error;
  }
  if (!body.session) throw new Error('server');
  return body.session;
}

export function authErrorMessage(error: unknown) {
  if (error instanceof Error && error.name === 'rate-limit') return error.message;
  if (error instanceof Error && error.name === 'not-admin') return 'Nuk keni akses në panel';
  if (error instanceof Error && error.name === 'server') return 'Gabim i serverit. Provo përsëri.';
  if (error instanceof TypeError || (error instanceof Error && error.message === 'network')) return 'Nuk u lidh me serverin. Provo përsëri.';
  return 'Përdoruesi ose fjalëkalimi i gabuar';
}

export type AuthState = { session: Session | null; user: User | null; isAdmin: boolean; loading: boolean };
