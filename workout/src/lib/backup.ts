// Automatic cloud backup to TEMPO's own Cloudflare Worker (server/backup-worker). This phone gets a random backup
// id and secret, stored locally; together they are the recovery code shown in Settings. After any change the whole
// saved state is sent (at most about once a minute), and again whenever the app goes to the background or comes
// back online. The server keeps the latest copy and one copy per day for 90 days; the app restores the latest.
//
// A backup that fails says so. A send that never settles is cut off after 15 s and counted as a failure, so one lost
// request can never leave every later backup waiting behind it. Back up now waits for a backup already on its way
// and reports how it went. Consecutive failures are counted (`fails`); Settings shows them after three automatic
// tries in a row, or at once when Back up now failed, and keeps saying so until the next success.
//
// Before a wipe (Start over, Erase), keepBeforeWipe() keeps the log as it was on this phone, in a dated key of its own
// (tempo.snapshot.<date>; the app never replaces or deletes one), and sends it to the cloud once. Automatic backups
// then hold for a day from the moment that copy lands, so the wiped log cannot replace the cloud's copy (it would
// replace the latest copy and that day's copy). Back up now replaces it on purpose and ends the hold.
import { getState, subscribe } from '../logic/store';
import { type AppState, parseState } from '../logic/storage';

const URL = 'https://tempo-backup.noahgaudette77.workers.dev';
const KEY = 'tempo.backup';
const GAP = 65_000;
/** the Worker takes one write a minute per backup id; a write inside that minute is answered `throttled` */
const THROTTLE = 60_000;
/** a send that has not settled by then has failed */
export const TIMEOUT = 15_000;
/** how long automatic backups hold after a wipe, from the moment the copy before it lands in the cloud */
export const HOLD = 24 * 3_600_000;
/** where the copies kept before a wipe live: tempo.snapshot.<date>, then .<date>.2 and on, never replaced */
export const SNAPSHOT = 'tempo.snapshot.';

/** A browser driven by automation (the QA scripts, Lighthouse) never sends a backup: what it holds is a test fixture,
 *  and with a fresh id on every run it would fill the owner's backup store with copies of it. Phones never set this. */
export const automated = () => typeof navigator !== 'undefined' && navigator.webdriver === true;
const offline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

type Info = {
  id: string;
  secret: string;
  /** when the last backup landed (the last good one) */
  lastAt?: string;
  lastHash?: string;
  /** why the last try failed; cleared by the next success */
  error?: string;
  /** failed tries in a row, cleared by the next success */
  fails?: number;
  /** who made the last failed try: Back up now ('you') or the app on its own ('auto') */
  failedBy?: 'you' | 'auto';
  /** set after a wipe: automatic backups hold until then, so the cloud keeps the log as it was */
  pausedUntil?: string;
  /** the copy kept before a wipe, still to reach the cloud (its tempo.snapshot.* key) */
  pending?: string;
};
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
/** Until when automatic backups hold after a wipe; null when they do not. */
export const pausedUntil = (now = Date.now()): Date | null => {
  const t = info.pausedUntil ? Date.parse(info.pausedUntil) : NaN;
  return t > now ? new Date(t) : null;
};
/** True while a backup is on its way. */
export const backingUp = () => !!flight;

const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };
const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------------------------------------------
// Copies kept on this phone before a wipe
// ---------------------------------------------------------------------------------------------------------------

export type SnapshotKind = 'start-over' | 'erase';
export interface Snapshot { key: string; savedAt: string; kind?: SnapshotKind; state: AppState }

/**
 * Keep a copy of `state` on this phone under tempo.snapshot.<date>, or .<date>.2 and on when that day already has
 * one: a copy is never replaced, and the app never deletes one. Returns its key, or null when the phone had no room.
 */
export function keepSnapshot(state: AppState, date: string, kind?: SnapshotKind, at = new Date()): string | null {
  try {
    let key = `${SNAPSHOT}${date}`;
    for (let n = 2; localStorage.getItem(key) !== null; n++) key = `${SNAPSHOT}${date}.${n}`;
    localStorage.setItem(key, JSON.stringify({ savedAt: at.toISOString(), kind, state }));
    return localStorage.getItem(key) !== null ? key : null;
  } catch {
    return null;
  }
}

/** One kept copy, read back through parseState; null when it is missing or cannot be read (it is left as it is). */
export function readSnapshot(key: string): Snapshot | null {
  try {
    const v = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (!v || typeof v !== 'object') return null;
    return { key, savedAt: String(v.savedAt ?? ''), kind: v.kind, state: parseState(v.state) };
  } catch {
    return null;
  }
}

/** Every copy kept before a wipe, newest first (two kept in the same moment: the later key first). */
export function snapshots(): Snapshot[] {
  const keys: string[] = [];
  try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k?.startsWith(SNAPSHOT)) keys.push(k); } } catch { /* storage blocked */ }
  const seq = (k: string) => Number(/\.(\d+)$/.exec(k.slice(SNAPSHOT.length))?.[1] ?? 1);
  return keys.map(readSnapshot).filter((s): s is Snapshot => !!s)
    .sort((a, b) => (a.savedAt < b.savedAt ? 1 : a.savedAt > b.savedAt ? -1 : seq(b.key) - seq(a.key)));
}

/** Nothing in it worth bringing back: no session, weigh-in, habit or session in progress. */
const hollow = (s: AppState) => !s.sessions.length && !s.body.length && !s.active && !Object.keys(s.habits).length && !Object.keys(s.protein ?? {}).length;

/**
 * Before a wipe. Keeps `state` (the log as it is now) on this phone, sends it to the cloud once, and holds automatic
 * backups so the wiped log cannot replace that copy. When an earlier wipe's copy is already being kept in the cloud,
 * that one stays there (it holds more) and the hold starts again from now. `kept` is the new copy's key; it is null
 * when there was nothing to keep or no room to keep it (`room` false: the caller decides whether to go on).
 */
export function keepBeforeWipe(state: AppState, date: string, kind: SnapshotKind, now = new Date()): { kept: string | null; room: boolean } {
  if (hollow(state)) return { kept: null, room: true };
  const kept = keepSnapshot(state, date, kind, now);
  if (!kept) return { kept: null, room: false };
  const guarding = !!info.pending || !!pausedUntil(now.getTime());
  save({ pausedUntil: new Date(now.getTime() + HOLD).toISOString(), ...(guarding ? {} : { pending: kept }) });
  if (!guarding) void backupNow();
  return { kept, room: true };
}

/** Automatic backups carry on (the kept copy has come back into the log, so nothing can be lost by sending it). */
export function resumeBackups() {
  if (info.pausedUntil || info.pending) save({ pausedUntil: undefined, pending: undefined });
}

// ---------------------------------------------------------------------------------------------------------------
// Sending
// ---------------------------------------------------------------------------------------------------------------

let lastPut = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let flight: Promise<boolean> | null = null;

type Put = { ok: true; savedAt: string } | { ok: false; throttled: true } | { ok: false; throttled?: false; error: string };
/** One PUT, cut off after TIMEOUT. */
async function put(body: string): Promise<Put> {
  const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let late = false;
  const t = setTimeout(() => { late = true; ac?.abort(); }, TIMEOUT);
  try {
    const r = await fetch(`${URL}/backup/${info.id}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'X-Tempo-Secret': info.secret }, body,
      keepalive: body.length < 60_000, signal: ac?.signal,
    });
    const j = await r.json().catch(() => ({}));
    lastPut = Date.now();
    if (!r.ok) return { ok: false, error: j.error ?? `Error ${r.status}` };
    if (j.throttled) return { ok: false, throttled: true };
    return { ok: true, savedAt: j.savedAt ?? new Date().toISOString() };
  } catch {
    return { ok: false, error: late ? 'timed out' : 'unreachable' };
  } finally {
    clearTimeout(t);
  }
}

/** What goes out: a copy kept before a wipe that still owes the cloud a visit, then the log as it is now. */
async function send(force: boolean): Promise<boolean> {
  const kept = !force && info.pending ? readSnapshot(info.pending) : null;
  if (!force && info.pending && !kept) save({ pending: undefined }); // gone or unreadable: nothing left to send
  // held after a wipe: the cloud keeps the log as it was (only Back up now replaces it)
  if (!kept && !force && pausedUntil()) return true;
  const body = JSON.stringify(kept ? kept.state : getState());
  const h = hash(body);
  // already there: unchanged since the last good backup
  if (!kept && h === info.lastHash && !info.error && (!force || !pausedUntil())) return true;
  for (let tries = 0; ; tries++) {
    const r = await put(body);
    if (r.ok) {
      save({
        lastAt: r.savedAt, lastHash: h, error: undefined, fails: 0, failedBy: undefined,
        // the kept copy has landed: the hold runs a day from now (unless the hold was ended while it travelled: the
        // copy came back into the log, or Back up now replaced it)
        ...(kept && info.pending === kept.key ? { pending: undefined, pausedUntil: new Date(Date.now() + HOLD).toISOString() } : {}),
        // replaced on purpose: the hold is over
        ...(force ? { pending: undefined, pausedUntil: undefined } : {}),
      });
      return true;
    }
    if (r.throttled) {
      // the copy before this one landed under a minute ago. Back up now waits the minute out once and sends again;
      // the app on its own tries again after the gap.
      if (force && tries === 0) { await wait(Math.max(1_000, THROTTLE - (Date.now() - lastPut) + 1_500)); continue; }
      schedule();
      if (!force) return true;
    }
    // a failure Back up now reported stays its own until something lands: a later automatic one does not quiet it
    save({ error: 'error' in r ? r.error : 'busy', fails: (info.fails ?? 0) + 1, failedBy: force ? 'you' : info.failedBy ?? 'auto' });
    return false;
  }
}

/**
 * Send the current state now if it changed since the last backup. `force` is Back up now: it waits for a backup
 * already on its way and reports how that went; if that one landed and the log has changed since, it sends again. It
 * always sends what this phone holds now, ending any hold after a wipe. Resolves true when the cloud holds the copy.
 */
export async function backupNow(force = false): Promise<boolean> {
  if (automated() || offline()) return false;
  while (flight) {
    const went = await flight;
    if (!force) return went;
    // Back up now reports the try it waited for: that failure is now its own
    if (!went) { if (info.error) save({ failedBy: 'you' }); return false; }
    if (hash(JSON.stringify(getState())) === info.lastHash && !pausedUntil()) return true;
  }
  const go = send(force);
  flight = go;
  emit();
  try { return await go; } finally { if (flight === go) flight = null; emit(); }
}

function schedule() {
  clearTimeout(timer);
  // the first backup goes out soon; after that, at most about once a minute
  const gap = lastPut ? Math.max(15_000, GAP - (Date.now() - lastPut)) : 5_000;
  timer = setTimeout(() => void backupNow(), gap);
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

/** Adopt another phone's code, so this phone keeps backing up to the same place. A hold after a wipe protected the
 *  old place, so it ends with it. */
export function adoptCode(code: string) {
  const [id, secret] = code.trim().split('-');
  save({ id, secret, lastHash: undefined, lastAt: undefined, error: undefined, fails: 0, failedBy: undefined, pausedUntil: undefined, pending: undefined });
}

let started = false;
export function startAutoBackup() {
  if (started || typeof window === 'undefined' || automated()) return;
  started = true;
  subscribe(schedule);
  document.addEventListener('visibilitychange', () => { if (document.hidden) void backupNow(); });
  addEventListener('online', () => void backupNow());
  timer = setTimeout(() => void backupNow(), 5000);
}
