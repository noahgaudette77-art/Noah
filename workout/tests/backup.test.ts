// The cloud backup (src/lib/backup.ts) with fetch stubbed: nothing here reaches the network.
// Polish round 2: L2-30 (a failed backup is never silent) and L2-28 (a wipe never replaces the only copy kept off
// the phone).
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionLog } from '../src/data/types';

class Mem {
  m = new Map<string, string>();
  get length() { return this.m.size; }
  key(i: number) { return [...this.m.keys()][i] ?? null; }
  getItem(k: string) { return this.m.has(k) ? this.m.get(k)! : null; }
  setItem(k: string, v: string) { this.m.set(k, String(v)); }
  removeItem(k: string) { this.m.delete(k); }
  clear() { this.m.clear(); }
}

const ok = () => Promise.resolve(new Response(JSON.stringify({ ok: true, savedAt: new Date().toISOString() }), { status: 200 }));
const down = () => Promise.reject(new TypeError('Failed to fetch'));
const throttled = () => Promise.resolve(new Response(JSON.stringify({ ok: true, throttled: true }), { status: 200 }));
/** a request that never settles until it is aborted */
const hang = (_u: unknown, init?: RequestInit) => new Promise<Response>((_, rej) => {
  init?.signal?.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')));
});

async function boot(impl: (u: unknown, init?: RequestInit) => Promise<Response>) {
  vi.resetModules();
  const ls = new Mem();
  vi.stubGlobal('localStorage', ls);
  vi.stubGlobal('navigator', { webdriver: false, onLine: true });
  const fetchSpy = vi.fn(impl);
  vi.stubGlobal('fetch', fetchSpy);
  const store = await import('../src/logic/store');
  const { emptyState } = await import('../src/logic/storage');
  const backup = await import('../src/lib/backup');
  return { ls, fetchSpy, store, emptyState, backup };
}
const session = (date: string, n: number): SessionLog => ({ id: `${date}-${n}`, date, dayKey: 'upperA', startedAt: Date.parse(`${date}T11:00:00Z`) + n, finishedAt: Date.parse(`${date}T12:00:00Z`), exercises: [], cardioDone: [] });
const sent = (spy: ReturnType<typeof vi.fn>, i: number) => JSON.parse(String((spy.mock.calls[i][1] as RequestInit).body));

afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.resetModules(); });

describe('a failed backup says so', () => {
  it('a send that never settles is cut off after 15 s and reported, and the next one is not stuck behind it', async () => {
    vi.useFakeTimers();
    const { backup, fetchSpy } = await boot(hang);
    const mine = backup.backupNow(true);
    expect(backup.backingUp()).toBe(true);
    await vi.advanceTimersByTimeAsync(backup.TIMEOUT);
    expect(await mine).toBe(false);
    expect(backup.backupInfo()).toMatchObject({ error: 'timed out', failedBy: 'you', fails: 1 });
    expect(backup.backingUp()).toBe(false);
    fetchSpy.mockImplementation(ok);
    expect(await backup.backupNow(true)).toBe(true);
    expect(backup.backupInfo()).toMatchObject({ error: undefined, failedBy: undefined, fails: 0 });
    expect(backup.backupInfo().lastAt).toBeTruthy();
  });

  it('Back up now waits for the backup already on its way and reports how it went', async () => {
    let release: (r: Response) => void = () => {};
    const { backup, fetchSpy } = await boot(() => new Promise<Response>((res) => { release = res; }));
    const auto = backup.backupNow();
    const mine = backup.backupNow(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    release(new Response(JSON.stringify({ ok: true, savedAt: '2026-12-14T16:02:00.000Z' }), { status: 200 }));
    expect(await auto).toBe(true);
    expect(await mine).toBe(true);
    // the log had not changed since: one send was enough
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(backup.backupInfo().lastAt).toBe('2026-12-14T16:02:00.000Z');
  });

  it('a failure Back up now waited for is reported as its own', async () => {
    let fail: (e: Error) => void = () => {};
    const { backup } = await boot(() => new Promise<Response>((_, rej) => { fail = rej; }));
    const auto = backup.backupNow();
    const mine = backup.backupNow(true);
    fail(new TypeError('Failed to fetch'));
    expect(await auto).toBe(false);
    expect(await mine).toBe(false);
    expect(backup.backupInfo()).toMatchObject({ error: 'unreachable', failedBy: 'you' });
  });

  it('counts failed automatic tries in a row; a success clears them', async () => {
    const { backup, fetchSpy } = await boot(down);
    for (let i = 0; i < 3; i++) expect(await backup.backupNow()).toBe(false);
    expect(backup.backupInfo()).toMatchObject({ fails: 3, failedBy: 'auto', error: 'unreachable' });
    fetchSpy.mockImplementation(ok);
    expect(await backup.backupNow()).toBe(true);
    expect(backup.backupInfo()).toMatchObject({ fails: 0, failedBy: undefined, error: undefined });
  });

  it('a failure Back up now reported is not quieted by a later automatic one', async () => {
    const { backup } = await boot(down);
    expect(await backup.backupNow(true)).toBe(false);
    expect(await backup.backupNow()).toBe(false);
    expect(backup.backupInfo()).toMatchObject({ failedBy: 'you', fails: 2 });
  });

  it('a refusal from the Worker is a failure with its reason', async () => {
    const { backup } = await boot(() => Promise.resolve(new Response(JSON.stringify({ error: 'too large' }), { status: 413 })));
    expect(await backup.backupNow(true)).toBe(false);
    expect(backup.backupInfo()).toMatchObject({ error: 'too large', failedBy: 'you' });
  });
});

describe('a wipe keeps the old log, on the phone and in the cloud', () => {
  it('keeps a dated copy, sends it once, then holds automatic backups for a day', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-14T16:02:00Z'));
    const { backup, store, emptyState, fetchSpy, ls } = await boot(ok);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1), session('2026-12-10', 2)] });
    const { kept, room } = backup.keepBeforeWipe(store.getState(), '2026-12-14', 'start-over');
    expect(room).toBe(true);
    expect(kept).toBe('tempo.snapshot.2026-12-14');
    store.setState((s) => ({ ...s, sessions: [] })); // the wipe
    await backup.backupNow(); // waits for the copy on its way
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(sent(fetchSpy, 0).sessions).toHaveLength(2);
    // on the phone, as it was
    expect(JSON.parse(ls.getItem('tempo.snapshot.2026-12-14')!).state.sessions).toHaveLength(2);
    expect(backup.readSnapshot(kept!)?.state.sessions).toHaveLength(2);
    // held for a day from the moment the copy landed
    expect(backup.pausedUntil()?.toISOString()).toBe('2026-12-15T16:02:00.000Z');
    expect(await backup.backupNow()).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    // a day later the fresh log goes out on its own
    vi.setSystemTime(new Date('2026-12-15T16:03:00Z'));
    expect(backup.pausedUntil()).toBeNull();
    expect(await backup.backupNow()).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(sent(fetchSpy, 1).sessions).toHaveLength(0);
  });

  it('Back up now replaces the cloud copy on purpose and ends the hold; the phone keeps its copy', async () => {
    const { backup, store, emptyState, fetchSpy, ls } = await boot(ok);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1)] });
    backup.keepBeforeWipe(store.getState(), '2026-12-14', 'erase');
    store.replaceState(emptyState());
    await backup.backupNow();
    expect(backup.pausedUntil()).not.toBeNull();
    expect(await backup.backupNow(true)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(sent(fetchSpy, 1).sessions).toHaveLength(0);
    expect(backup.pausedUntil()).toBeNull();
    expect(ls.getItem('tempo.snapshot.2026-12-14')).not.toBeNull();
  });

  it('a copy that could not be sent goes out at the next try, even while held', async () => {
    const { backup, store, emptyState, fetchSpy } = await boot(down);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1), session('2026-12-08', 2)] });
    const { kept } = backup.keepBeforeWipe(store.getState(), '2026-12-14', 'start-over');
    store.replaceState(emptyState());
    expect(await backup.backupNow()).toBe(false);
    expect(backup.backupInfo().pending).toBe(kept);
    fetchSpy.mockImplementation(ok);
    expect(await backup.backupNow()).toBe(true);
    const last = fetchSpy.mock.calls.length - 1;
    expect(sent(fetchSpy, last).sessions).toHaveLength(2);
    expect(backup.backupInfo().pending).toBeUndefined();
    expect(backup.pausedUntil()).not.toBeNull();
  });

  it('a copy the Worker turned away for its one-a-minute limit stays owed', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); // the retry it schedules never outlives the test
    const { backup, store, emptyState, fetchSpy } = await boot(throttled);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1)] });
    const { kept } = backup.keepBeforeWipe(store.getState(), '2026-12-14', 'start-over');
    store.replaceState(emptyState());
    await backup.backupNow();
    expect(backup.backupInfo().pending).toBe(kept);
    fetchSpy.mockImplementation(ok);
    await backup.backupNow();
    expect(sent(fetchSpy, fetchSpy.mock.calls.length - 1).sessions).toHaveLength(1);
    expect(backup.backupInfo().pending).toBeUndefined();
  });

  it('a second wipe the same day keeps both copies, and the cloud keeps the first', async () => {
    const { backup, store, emptyState, fetchSpy, ls } = await boot(ok);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-01', 1), session('2026-12-02', 2), session('2026-12-03', 3)] });
    backup.keepBeforeWipe(store.getState(), '2026-12-14', 'start-over');
    store.replaceState(emptyState());
    await backup.backupNow();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-14', 4)] });
    const second = backup.keepBeforeWipe(store.getState(), '2026-12-14', 'erase');
    expect(second.kept).toBe('tempo.snapshot.2026-12-14.2');
    store.replaceState(emptyState());
    await backup.backupNow();
    // nothing more went out: the cloud still holds the first copy, the fuller one
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(JSON.parse(ls.getItem('tempo.snapshot.2026-12-14')!).state.sessions).toHaveLength(3);
    expect(JSON.parse(ls.getItem('tempo.snapshot.2026-12-14.2')!).state.sessions).toHaveLength(1);
    expect(backup.snapshots().map((s) => s.key)).toEqual(['tempo.snapshot.2026-12-14.2', 'tempo.snapshot.2026-12-14']);
  });

  it('an empty log is wiped with no copy and no hold', async () => {
    const { backup, store, fetchSpy, ls } = await boot(ok);
    expect(backup.keepBeforeWipe(store.getState(), '2026-12-14', 'erase')).toEqual({ kept: null, room: true });
    expect(backup.pausedUntil()).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect([...ls.m.keys()].some((k) => k.startsWith('tempo.snapshot.'))).toBe(false);
  });

  it('says so when the phone has no room for the copy, and holds nothing', async () => {
    const { backup, store, emptyState, ls } = await boot(ok);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1)] });
    const full = ls.setItem.bind(ls);
    ls.setItem = (k: string, v: string) => { if (k.startsWith('tempo.snapshot.')) throw new Error('QuotaExceededError'); full(k, v); };
    expect(backup.keepBeforeWipe(store.getState(), '2026-12-14', 'erase')).toEqual({ kept: null, room: false });
    expect(backup.pausedUntil()).toBeNull();
  });

  it('a kept copy that lands after it was brought back does not start the hold again', async () => {
    let release: (r: Response) => void = () => {};
    const { backup, store, emptyState } = await boot(() => new Promise<Response>((res) => { release = res; }));
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1)] });
    const { kept } = backup.keepBeforeWipe(store.getState(), '2026-12-14', 'start-over');
    store.replaceState(emptyState());
    store.replaceState(backup.readSnapshot(kept!)!.state); // brought back while the copy is still on its way
    backup.resumeBackups();
    release(new Response(JSON.stringify({ ok: true, savedAt: new Date().toISOString() }), { status: 200 }));
    await backup.backupNow();
    expect(backup.pausedUntil()).toBeNull();
    expect(backup.backupInfo().pending).toBeUndefined();
  });

  it('bringing the copy back ends the hold', async () => {
    const { backup, store, emptyState } = await boot(ok);
    store.replaceState({ ...emptyState(), sessions: [session('2026-12-07', 1)] });
    backup.keepBeforeWipe(store.getState(), '2026-12-14', 'erase');
    await backup.backupNow();
    backup.resumeBackups();
    expect(backup.pausedUntil()).toBeNull();
    expect(backup.backupInfo().pending).toBeUndefined();
  });
});
