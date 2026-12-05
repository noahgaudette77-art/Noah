// Automatic cloud backup to TEMPO's own Cloudflare Worker (server/backup-worker). This phone gets a random backup
// id and secret, stored locally; together they are the recovery code shown in Settings. After any change the whole
// saved state is sent (at most about once a minute), and again whenever the app goes to the background or comes
// back online. The server keeps the latest copy and one copy per day for 90 days.
import { getState, subscribe } from '../logic/store';
import { type AppState, parseState } from '../logic/storage';

const URL = 'https://tempo-backup.noahgaudette77.workers.dev';
const KEY = 'tempo.backup';
const GAP = 65_000;
/** A browser driven by automation (the QA scripts, Lighthouse) never sends a backup: what it holds is a test fixture,
 *  and with a fresh id on every run it would fill the owner's backup store with copies of it. Phones never set this. */
export const automated = () => typeof navigator !== 'undefined' && navigator.webdriver === true;

type Info = { id: string; secret: string; lastAt?: string; lastHash?: string; error?: string };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((f) => f());
export const onBackupChange = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f); }; };

const rand = (n: number) => { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'; const b = crypto.getRandomValues(new Uint8Array(n)); return [...b].map((x) => a[x % a.length]).join(''); };
function load(): Info {
  try { const v = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (v?.id && v?.secret) return v; } catch { /* ignore */ }
  const fresh = { id: rand(20), secret: rand(32) };
  try { localStorage.setItem(KEY, JSON.stringify(fresh)); } catch { /* ignore */ }
  return fresh;
}
let info = load();
const save = (patch: Partial<Info>) => { info = { ...info, ...patch }; try { localStorage.setItem(KEY, JSON.stringify(info)); } catch { /* ignore */ } emit(); };

export const backupInfo = () => info;
/** The recovery code: type it on a new phone to bring everything back. */
export const recoveryCode = () => `${info.id}-${info.secret}`;

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

let lastPut = 0;
let timer = 0;
let inFlight = false;
/** Send the current state now if it changed since the last backup (or always, with force). */
export async function backupNow(force = false): Promise<boolean> {
  if (inFlight || automated() || (typeof navigator !== 'undefined' && !navigator.onLine)) return false;
  const body = JSON.stringify(getState());
  const h = hash(body);
  if (!force && h === info.lastHash) return true;
  inFlight = true;
  try {
    const r = await fetch(`${URL}/backup/${info.id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Tempo-Secret': info.secret }, body, keepalive: body.length < 60_000 });
    const j = await r.json().catch(() => ({}));
    lastPut = Date.now();
    if (!r.ok) { save({ error: j.error ?? `Error ${r.status}` }); return false; }
    if (j.throttled) { schedule(); return true; }
    save({ lastAt: j.savedAt ?? new Date().toISOString(), lastHash: h, error: undefined });
    return true;
  } catch { save({ error: 'Offline: will try again' }); return false; } finally { inFlight = false; }
}
function schedule() {
  clearTimeout(timer);
  // the first backup goes out soon; after that, at most about once a minute
  const wait = lastPut ? Math.max(15_000, GAP - (Date.now() - lastPut)) : 5_000;
  timer = window.setTimeout(() => void backupNow(), wait);
}

/** Download the latest backup for a recovery code (from this or another phone). */
export async function fetchBackup(code: string): Promise<{ savedAt: string; state: AppState }> {
  const m = code.trim().match(/^([A-Za-z0-9]{16,40})-([A-Za-z0-9]{24,64})$/);
  if (!m) throw new Error('That code does not look right. It is two parts joined by a dash.');
  const r = await fetch(`${URL}/backup/${m[1]}`, { headers: { 'X-Tempo-Secret': m[2] } });
  const j = await r.json().catch(() => ({}));
  if (r.status === 403) throw new Error('That code does not match any backup.');
  if (!r.ok) throw new Error(j.error === 'no backup yet' ? 'No backup has been saved with that code yet.' : `Could not load the backup (${r.status}).`);
  return { savedAt: j.savedAt, state: parseState(j.state) };
}

/** Adopt another phone's code, so this phone keeps backing up to the same place. */
export function adoptCode(code: string) {
  const [id, secret] = code.trim().split('-');
  save({ id, secret, lastHash: undefined, lastAt: undefined, error: undefined });
}

let started = false;
export function startAutoBackup() {
  if (started || typeof window === 'undefined' || automated()) return;
  started = true;
  subscribe(schedule);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void backupNow(); });
  addEventListener('online', () => void backupNow());
  timer = window.setTimeout(() => void backupNow(), 5000);
}
