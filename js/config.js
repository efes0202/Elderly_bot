/**
 * Centrale databasekoppeling voor elk toestel.
 * Vul dit één keer in na het uitvoeren van supabase/eldy_schema.sql.
 * Gebruik de Project URL en de anon key of de nieuwe publishable key.
 * Zet hier nooit een service role key of een secret key.
 * Leeg laten houdt Eldy volledig lokaal in de browser.
 */
export const ELDY_CONFIG = {
  supabaseUrl: '',
  supabaseKey: '',
};

export function resolvedConfig() {
  const test = globalThis.ELDY_TEST_CONFIG;
  const source = test && test.supabaseUrl && test.supabaseKey ? test : ELDY_CONFIG;
  return {
    supabaseUrl: String(source.supabaseUrl || '').trim().replace(/\/$/, ''),
    supabaseKey: String(source.supabaseKey || source.supabaseAnonKey || '').trim(),
  };
}

export function supabaseReady() {
  const cfg = resolvedConfig();
  return Boolean(cfg.supabaseUrl && cfg.supabaseKey);
}

export function supabaseHeaders(key = resolvedConfig().supabaseKey) {
  const headers = {
    apikey: key,
    'Content-Type': 'application/json',
  };
  if (key && !key.startsWith('sb_publishable_') && !key.startsWith('sb_secret_')) {
    headers.Authorization = `Bearer ${key}`;
  }
  return headers;
}
