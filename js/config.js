/**
 * Centrale databasekoppeling voor elk toestel.
 * Publieke browserwaarden. Nooit een service role key of secret key.
 * Eldy gebruikt alleen functies en tabellen met het voorvoegsel eldy_.
 * Zolang supabase/eldy_schema.sql nog niet is uitgevoerd, blijft de app lokaal werken.
 */
export const ELDY_CONFIG = {
  supabaseUrl: 'https://yzkfclmuibnslpvknwfr.supabase.co',
  supabaseKey: 'sb_publishable_E0myK_76cxjwFkJLuUk0cQ_I-_6O1Kp',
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
