// The recovery code (src/screens/Settings.tsx). The screen sets it as two labelled blocks, ID and Key, with no dash
// (polish round 3, L3-47), so the restore field takes it however a hand may copy it: with its dash, the two parts apart
// (a space or a line break), in the groups the screen sets, or all 52 characters run together. Every one of them finds
// the backup and is adopted as the same code. fetch is stubbed: nothing here reaches the network.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { adoptCode, fetchBackup, recoveryCode } from '../src/lib/backup';
import { emptyState } from '../src/logic/storage';
import { codeFrom } from '../src/screens/Settings';

// a made-up code in the backup's own shape: a 20-character id and a 32-character secret
const ID = 'AbCdEfGhJkMnPqRsTuVw';
const SECRET = 'x2y3z4a5b6c7d8e9f2g3h4j5k6m7n8p9';
const CODE = `${ID}-${SECRET}`;
const fours = (s: string) => s.match(/.{1,4}/g)!.join(' ');
const SAVED = '2026-12-14T15:00:00.000Z';

/** the backup Worker, as far as fetchBackup sees it: the latest copy for this id and secret, 403 for anything else */
function stubBackup() {
  const spy = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const secret = new Headers(init?.headers).get('X-Tempo-Secret');
    if (String(url).endsWith(`/backup/${ID}`) && secret === SECRET) {
      return new Response(JSON.stringify({ savedAt: SAVED, state: { ...emptyState(), sessions: [] } }), { status: 200 });
    }
    return new Response(JSON.stringify({ error: 'forbidden' }), { status: 403 });
  });
  vi.stubGlobal('fetch', spy);
  return spy;
}

afterEach(() => { vi.unstubAllGlobals(); });

const forms: [string, string][] = [
  ['id-secret, as Copy copies it', CODE],
  ['id secret', `${ID} ${SECRET}`],
  ['id and secret on two lines', `${ID}\n${SECRET}`],
  ['the bare 52 characters', `${ID}${SECRET}`],
  ['the groups as the screen sets them, copied by hand', `${fours(ID)}\n${fours(SECRET.slice(0, 16))}\n${fours(SECRET.slice(16))}`],
  ['the groups on one line', `${fours(ID)} ${fours(SECRET)}`],
  ['with space around it and a Windows line break', `  ${ID}\r\n${SECRET}\n`],
  ['the dash with space around it', `${fours(ID)} - ${fours(SECRET)}`],
];

describe('the restore field takes the code with or without its dash', () => {
  it.each(forms)('%s reads as id-secret', (_, typed) => {
    expect(codeFrom(typed)).toBe(CODE);
  });

  it.each(forms)('%s finds the backup', async (_, typed) => {
    const spy = stubBackup();
    const found = await fetchBackup(codeFrom(typed));
    expect(found.savedAt).toBe(SAVED);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it.each(forms)('%s is adopted as the same code', (_, typed) => {
    adoptCode(codeFrom(typed));
    expect(recoveryCode()).toBe(CODE);
  });

  it('a code with a character missing finds nothing and asks for nothing', async () => {
    const spy = stubBackup();
    await expect(fetchBackup(codeFrom(`${ID}${SECRET.slice(1)}`))).rejects.toThrow();
    expect(spy).not.toHaveBeenCalled();
  });

  it('a wrong secret is turned away by the backup, not by the field', async () => {
    stubBackup();
    await expect(fetchBackup(codeFrom(`${ID} ${SECRET.replace('x', 'y')}`))).rejects.toThrow('That code does not match any backup.');
  });
});
