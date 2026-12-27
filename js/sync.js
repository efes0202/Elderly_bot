/** Optionele Supabase-sync. Zonder centrale configuratie blijft alles lokaal. */

import { resolvedConfig, supabaseHeaders, supabaseReady } from './config.js';
import { mergeHousehold } from './merge.js';

const OWNER_KEY = 'eldy_owner_token';
const REVISION_KEY = 'eldy_owner_revision';

export function syncConfigured() {
  return supabaseReady();
}

function randomToken() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function ownerToken() {
  try {
    const existing = localStorage.getItem(OWNER_KEY);
    if (existing && existing.length >= 32) return existing;
    const token = randomToken();
    localStorage.setItem(OWNER_KEY, token);
    return token;
  } catch {
    return '';
  }
}

export function newLinkToken() {
  return randomToken();
}

export function storedRevision() {
  const n = Number(localStorage.getItem(REVISION_KEY) || 0);
  return Number.isFinite(n) ? n : 0;
}

export function rememberRevision(revision) {
  localStorage.setItem(REVISION_KEY, String(revision || 0));
}

export function guestLink(search = window.location.search) {
  const params = new URLSearchParams(search);
  const family = params.get('familie');
  const friend = params.get('vriend');
  if (family) return { role: 'family', token: family };
  if (friend) return { role: 'friend', token: friend };
  return null;
}

export function linkUrl(role, token) {
  const url = new URL(window.location.href);
  url.search = '';
  url.searchParams.set(role === 'family' ? 'familie' : 'vriend', token);
  return url.toString();
}

async function rpc(name, body) {
  const cfg = resolvedConfig();
  if (!cfg.supabaseUrl || !cfg.supabaseKey) return { ok: false, skipped: true };
  const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: supabaseHeaders(cfg.supabaseKey),
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) return { ok: false, error: text || res.statusText };
  return { ok: true, data: text ? JSON.parse(text) : null };
}

export async function pushOwnerState(state) {
  if (!syncConfigured()) return { ok: false, skipped: true };
  const token = ownerToken();
  if (!token) return { ok: false, skipped: true };
  try {
    const result = await rpc('eldy_owner_save', {
      p_token: token,
      p_state: state,
      p_revision: storedRevision(),
    });
    if (!result.ok) return result;
    rememberRevision(result.data?.revision || storedRevision());
    return { ok: true, revision: result.data?.revision, state: result.data?.state, conflict: !!result.data?.conflict };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function pullOwnerState() {
  if (!syncConfigured()) return { ok: false, skipped: true };
  const token = ownerToken();
  if (!token) return { ok: false, skipped: true };
  try {
    const result = await rpc('eldy_owner_load', { p_token: token });
    if (!result.ok) return result;
    if (!result.data) return { ok: true, state: null, revision: 0 };
    rememberRevision(result.data.revision || 0);
    return { ok: true, state: result.data.state, revision: result.data.revision };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}

export async function syncOwner(localState) {
  const pulled = await pullOwnerState();
  if (!pulled.ok) return pulled;
  const merged = pulled.state ? mergeHousehold(localState, pulled.state) : localState;
  const pushed = await pushOwnerState(merged);
  if (!pushed.ok) return { ...pushed, state: merged };
  return { ok: true, state: pushed.state || merged, revision: pushed.revision, conflict: pushed.conflict };
}

export async function createAccessLink(role, friendId, label) {
  const linkToken = newLinkToken();
  const result = await rpc('eldy_create_link', {
    p_owner_token: ownerToken(),
    p_link_token: linkToken,
    p_role: role,
    p_friend_id: friendId || '',
    p_label: label || '',
  });
  if (!result.ok) return result;
  return { ok: true, id: result.data?.id, token: linkToken, url: linkUrl(role, linkToken) };
}

export async function listAccessLinks() {
  return rpc('eldy_list_links', { p_owner_token: ownerToken() });
}

export async function revokeAccessLink(id) {
  return rpc('eldy_revoke_link', { p_owner_token: ownerToken(), p_link_id: id });
}

export async function loadGuest(guest) {
  if (!guest) return { ok: false, skipped: true };
  const name = guest.role === 'family' ? 'eldy_family_load' : 'eldy_friend_load';
  return rpc(name, { p_token: guest.token });
}

export async function guestAction(guest, action, payload = {}) {
  if (guest.role === 'family' && action === 'message') {
    return rpc('eldy_family_message', { p_token: guest.token, p_text: payload.text });
  }
  if (guest.role === 'family' && action === 'decide') {
    return rpc('eldy_family_decide', { p_token: guest.token, p_approval_id: payload.id, p_decision: payload.decision });
  }
  if (guest.role === 'friend' && action === 'accept') {
    return rpc('eldy_friend_accept', { p_token: guest.token });
  }
  if (guest.role === 'friend' && action === 'message') {
    return rpc('eldy_friend_message', { p_token: guest.token, p_text: payload.text });
  }
  if (guest.role === 'friend' && action === 'respond') {
    return rpc('eldy_friend_respond', { p_token: guest.token, p_request_id: payload.id, p_answer: payload.answer });
  }
  return { ok: false, error: 'onbekende actie' };
}

export function syncStatusText(last) {
  if (!syncConfigured()) return 'Gegevens blijven in deze browser.';
  if (!last) return 'Berichten worden gedeeld met gekoppelde toestellen.';
  if (last.skipped) return 'Gegevens blijven in deze browser.';
  if (last.ok) return 'Bijgewerkt.';
  return 'Even geen verbinding. De gegevens blijven in deze browser.';
}
