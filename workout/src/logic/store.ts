import { useSyncExternalStore } from 'react';
import { type AppState, load, save } from './storage';

let state: AppState = typeof localStorage !== 'undefined' ? load() : load();

// One-time fresh start requested by the owner (the logged Upper A was a test). Clears workouts, the session in
// progress and habit check-offs once per device; weigh-ins and settings stay. Never runs again on that device.
const RESET_KEY = 'tempo.reset.2026-11-28';
try {
  if (typeof localStorage !== 'undefined' && !localStorage.getItem(RESET_KEY)) {
    state = { ...state, sessions: [], active: null, habits: {} };
    save(state);
    localStorage.removeItem('tempo.punched');
    localStorage.setItem(RESET_KEY, '1');
  }
} catch { /* storage blocked: nothing to reset */ }
const listeners = new Set<() => void>();

export const getState = () => state;

export function setState(fn: (s: AppState) => AppState) {
  state = fn(state);
  save(state);
  listeners.forEach((l) => l());
}

export function replaceState(next: AppState) {
  setState(() => next);
}

/** Listen to every saved change (used by the cloud backup). */
export const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useStore<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => sel(state), () => sel(state));
}
