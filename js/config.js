/** Publieke koppelgegevens. Nooit een service role of API-geheim hier zetten. */
export const ELDY_CONFIG = {
  supabaseUrl: '',
  supabaseAnonKey: '',
};

export function supabaseReady() {
  return Boolean(ELDY_CONFIG.supabaseUrl && ELDY_CONFIG.supabaseAnonKey);
}

export function readBrowserConfig() {
  try {
    const raw = localStorage.getItem('eldy_supabase_config');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.supabaseUrl && parsed?.supabaseAnonKey) return parsed;
  } catch {
    /* lokale opslag kan ontbreken */
  }
  return null;
}
