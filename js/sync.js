/** Optionele Supabase-sync. Zonder URL en anon key blijft alles lokaal. */

import { ELDY_CONFIG, supabaseReady } from './config.js';

const CONFIG_KEY = 'eldy_supabase_config';
const TOKEN_KEY = 'eldy_pairing_token';

export function readStoredConfig() {
  try {
    const raw = localStorage.getItem(CONFIG_KEY);
    if (!raw) return { supabaseUrl: '', supabaseAnonKey: '' };
    const parsed = JSON.parse(raw);
    return {
      supabaseUrl: String(parsed.supabaseUrl || '').trim(),
      supabaseAnonKey: String(parsed.supabaseAnonKey || '').trim(),
    };
  } catch {
    return { supabaseUrl: '', supabaseAnonKey: '' };
  }
}

export function activeConfig() {
  const stored = readStoredConfig();
  return {
    supabaseUrl: stored.supabaseUrl || ELDY_CONFIG.supabaseUrl,
    supabaseAnonKey: stored.supabaseAnonKey || ELDY_CONFIG.supabaseAnonKey,
  };
}

export function syncConfigured() {
  const cfg = activeConfig();
  return Boolean(cfg.supabaseUrl && cfg.supabaseAnonKey) || supabaseReady();
}

export function saveStoredConfig(supabaseUrl, supabaseAnonKey) {
  const next = {
    supabaseUrl: String(supabaseUrl || '').trim().replace(/\/$/, ''),
    supabaseAnonKey: String(supabaseAnonKey || '').trim(),
  };
  localStorage.setItem(CONFIG_KEY, JSON.stringify(next));
  return next;
}

export function pairingToken() {
  try {
    const existing = localStorage.getItem(TOKEN_KEY);
    if (existing && existing.length >= 32) return existing;
    const bytes = new Uint8Array(24);
    crypto.getRandomValues(bytes);
    const token = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    localStorage.setItem(TOKEN_KEY, token);
    return token;
  } catch {
    return '';
  }
}

export function rememberPairingToken(token) {
  const clean = String(token || '').trim();
  if (!/^[A-Za-z0-9_-]{32,}$/.test(clean)) return false;
  localStorage.setItem(TOKEN_KEY, clean);
  return true;
}

export function pairingUrl(token = pairingToken()) {
  const url = new URL(window.location.href);
  url.searchParams.set('eldy', token);
  return url.toString();
}

async function rpc(name, body) {
  const cfg = activeConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseAnonKey) {
    return { ok: false, skipped: true };
  }
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: {
      apikey: cfg.supabaseAnonKey,
      Authorization: `Bearer ${cfg.supabaseAnonKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text();
    return { ok: false, error: detail || res.statusText };
  }
  const text = await res.text();
  return { ok: true, data: text ? JSON.parse(text) : null };
}

export async function pushState(state) {
  if (!syncConfigured()) return { ok: false, skipped: true };
  const token = pairingToken();
  if (!token) return { ok: false, skipped: true };
  try {
    return await rpc('eldy_save_state', { p_token: token, p_state: state });
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pullState() {
  if (!syncConfigured()) return { ok: false, skipped: true };
  const token = pairingToken();
  if (!token) return { ok: false, skipped: true };
  try {
    const result = await rpc('eldy_load_state', { p_token: token });
    if (!result.ok) return result;
    return { ok: true, state: result.data };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export function syncStatusText(last) {
  if (!syncConfigured()) return 'Alleen in deze browser. Supabase is nog niet gekoppeld.';
  if (!last) return 'Supabase gekoppeld. Lokale gegevens blijven de basis.';
  if (last.skipped) return 'Alleen in deze browser. Supabase is nog niet gekoppeld.';
  if (last.ok) return 'Laatst bewaard in Supabase en in deze browser.';
  return 'Supabase was niet bereikbaar. De gegevens blijven in deze browser.';
}
