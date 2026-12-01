const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim();
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim();
export const supabaseLoginEmail = import.meta.env.VITE_SUPABASE_LOGIN_EMAIL?.trim() || '';

const supabaseClientConfigured = Boolean(supabaseUrl && supabaseAnonKey);
export const supabaseConfigured = Boolean(supabaseClientConfigured && supabaseLoginEmail);
let clientPromise;

export async function getSupabaseClient() {
  if (!supabaseClientConfigured) return null;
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
