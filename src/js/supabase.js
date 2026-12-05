const rawSupabaseUrl = import.meta.env?.VITE_SUPABASE_URL?.trim() || '';
const rawSupabaseAnonKey = import.meta.env?.VITE_SUPABASE_ANON_KEY?.trim() || '';

function resolveSupabaseUrl(value) {
  if (!value) return '';
  const isDev = Boolean(import.meta.env?.DEV);
  if (isDev && typeof window !== 'undefined') {
    if (value.startsWith('/') && !value.startsWith('//')) {
      return `${window.location.origin}${value}`;
    }
    try {
      const parsed = new URL(value);
      const isLoopbackTarget = parsed.protocol === 'http:' && (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
      const isLocalBrowser = window.location.hostname === '127.0.0.1' || window.location.hostname === 'localhost';
      if (isLoopbackTarget && !isLocalBrowser) {
        return `${window.location.origin}/_supabase`;
      }
    } catch {
      return '';
    }
  }
  try {
    const parsed = new URL(value);
    if (parsed.protocol === 'https:' || (isDev && parsed.protocol === 'http:')) {
      return value;
    }
  } catch {
    return '';
  }
  return '';
}

const supabaseUrl = resolveSupabaseUrl(rawSupabaseUrl);
const supabaseAnonKey = /^sb_secret_/i.test(rawSupabaseAnonKey) ? '' : rawSupabaseAnonKey;

export const supabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);
let clientPromise;

export async function getSupabaseClient() {
  if (!supabaseConfigured) return null;
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js').then(({ createClient }) => createClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        auth: {
          autoRefreshToken: true,
          detectSessionInUrl: true,
          persistSession: true,
        },
      }
    )).catch((error) => {
      clientPromise = null;
      throw error;
    });
  }
  return clientPromise;
}
