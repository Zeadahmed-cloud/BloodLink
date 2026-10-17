export type SupabasePublicConfig = {
  url: string;
  anonKey: string;
};

/**
 * Reads only the public mobile-app Supabase values. A null result means the
 * project has not been configured yet; server-side service-role keys must not
 * be placed in the app bundle.
 */
export function getSupabasePublicConfig(): SupabasePublicConfig | null {
  const url = process.env.EXPO_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  return { url, anonKey };
}
