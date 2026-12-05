import { afterEach, describe, expect, it, vi } from 'vitest';

// A browser driven by automation must never reach the owner's backup store (QA runs carry fixture data).
describe('cloud backup under automation', () => {
  afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

  it('sends nothing when navigator.webdriver is set', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('navigator', { webdriver: true, onLine: true });
    const { automated, backupNow } = await import('../src/lib/backup');
    expect(automated()).toBe(true);
    expect(await backupNow(true)).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('still sends from a normal browser', async () => {
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ savedAt: '2026-12-05T00:00:00Z' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('navigator', { webdriver: false, onLine: true });
    const { automated, backupNow } = await import('../src/lib/backup');
    expect(automated()).toBe(false);
    expect(await backupNow(true)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
