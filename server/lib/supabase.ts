import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getEnv(key: string): string {
  return (process.env[key] || '').trim();
}

export function getSupabaseConfig() {
  const url = getEnv('SUPABASE_URL') || getEnv('VITE_SUPABASE_URL');
  const anonKey = getEnv('SUPABASE_ANON_KEY') || getEnv('VITE_SUPABASE_ANON_KEY');
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');

  const isPlaceholder = (val: string) =>
    !val ||
    val.includes('YOUR_PROJECT_REF') ||
    val.includes('YOUR_SUPABASE_ANON_KEY') ||
    val === 'MY_SUPABASE_URL';

  const configured = !isPlaceholder(url) && !isPlaceholder(anonKey);
  return {
    configured,
    url: configured ? url : '',
    anonKey: configured ? anonKey : '',
    hasServiceRole: !isPlaceholder(serviceRoleKey),
  };
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseConfig().configured;
}

/**
 * Creates a request-scoped Supabase client authenticated as the calling user.
 * Because it uses the ANON key + the caller's verified JWT Bearer token,
 * PostgreSQL Row Level Security (RLS) remains strictly enforced on every query.
 */
export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  const { url, anonKey, configured } = getSupabaseConfig();
  if (!configured) {
    throw new Error('Supabase is not configured. Set SUPABASE_URL and SUPABASE_ANON_KEY.');
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Stateless public client used strictly for token verification (supabase.auth.getUser).
 */
export function createAuthVerificationClient(): SupabaseClient {
  const { url, anonKey, configured } = getSupabaseConfig();
  if (!configured) {
    throw new Error('Supabase is not configured.');
  }

  return createClient(url, anonKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}

/**
 * Optional server-only admin client (NEVER exposed to frontend).
 * Only used for trusted backend maintenance tasks if SUPABASE_SERVICE_ROLE_KEY is explicitly set.
 */
export function createAdminSupabaseClient(): SupabaseClient | null {
  const { url, configured, hasServiceRole } = getSupabaseConfig();
  const serviceRoleKey = getEnv('SUPABASE_SERVICE_ROLE_KEY');
  if (!configured || !hasServiceRole) {
    return null;
  }

  return createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
