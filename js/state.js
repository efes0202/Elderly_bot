import { STORAGE_KEY, createInitialState, resetDemoState } from './engine.js';
import { isOnboardingComplete } from './onboarding.js';
import { ensureSocialState } from './demo.js';

const LEGACY_KEYS = ['elderly_bot_demo_v1', 'elderly_bot_demo_v2'];

export function storageAvailable() {
  try {
    const k = '__elderly_bot_probe__';
    localStorage.setItem(k, '1');
    localStorage.removeItem(k);
    return true;
  } catch {
    return false;
  }
}

export function loadState() {
  try {
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (!parsed || (parsed.version !== 3 && parsed.version !== 4 && parsed.version !== 5)) return createInitialState();
    const migrated = ensureSocialState(parsed);
    if (migrated.onboarding?.complete && !isOnboardingComplete(migrated)) {
      return { ...migrated, onboarding: { ...migrated.onboarding, complete: false }, view: 'onboarding' };
    }
    return migrated;
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err };
  }
}

export function clearState() {
  try {
    localStorage.removeItem(STORAGE_KEY);
    for (const key of LEGACY_KEYS) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  return resetDemoState();
}
