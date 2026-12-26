import { STORAGE_KEY, createInitialState, resetDemoState } from './engine.js';

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw);
    if (!parsed || parsed.version !== 2) return createInitialState();
    return parsed;
  } catch {
    return createInitialState();
  }
}

export function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

export function clearState() {
  localStorage.removeItem(STORAGE_KEY);
  try {
    localStorage.removeItem('elderly_bot_demo_v1');
  } catch {
    /* ignore */
  }
  return resetDemoState();
}
