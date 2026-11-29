// Keep the phone's screen on while a session is running, so it never dims or locks between sets.
// Uses the Screen Wake Lock API (Safari 16.4+, Chrome); silently does nothing where it isn't supported.
// The browser drops the lock whenever the app is hidden, so it is taken again each time the app comes back.
import { useEffect } from 'react';

type Sentinel = { release: () => Promise<void> };

export function useWakeLock(active: boolean) {
  useEffect(() => {
    const wl = (navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<Sentinel> } }).wakeLock;
    if (!active || !wl) return;
    let lock: Sentinel | null = null;
    let gone = false;
    const take = async () => {
      if (document.visibilityState !== 'visible') return;
      try { lock = await wl.request('screen'); if (gone) void lock.release(); } catch { /* low battery mode or denied */ }
    };
    const onVis = () => { if (document.visibilityState === 'visible') void take(); };
    void take();
    document.addEventListener('visibilitychange', onVis);
    return () => { gone = true; document.removeEventListener('visibilitychange', onVis); void lock?.release().catch(() => {}); };
  }, [active]);
}
