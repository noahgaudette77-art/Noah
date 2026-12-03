import { useEffect, useRef, useState } from 'react';
import { Icon } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Button, Card, Sheet, Toggle } from '../components/ui';
import { META } from '../data/program';
import { fmtLong, todayISO } from '../logic/dates';
import { type AppState, emptyState, execLevel, mergeStates, parseState, vibeOf } from '../logic/storage';
import { replayIntro } from '../components/ColdOpen';
import { narrate, vfx } from '../lib/vibe';
import { getState, replaceState, setState, useStore } from '../logic/store';
import { canInstall, install, isStandalone, onInstallChange } from '../lib/install';
import { setVolume, unlockAudio, cue } from '../lib/audio';
import { mwLive, useQuota } from '../lib/mw';
import { adoptCode, backupInfo, backupNow, fetchBackup, onBackupChange, recoveryCode } from '../lib/backup';

const ago = (iso?: string) => {
  if (!iso) return 'not yet';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(iso).toLocaleDateString();
};

/** Automatic cloud backup: status, the recovery code, back up now, restore from a code. */
function CloudBackup({ onRestore }: { onRestore: (s: AppState, code: string) => void }) {
  const [info, setInfo] = useState(backupInfo());
  const [busy, setBusy] = useState('');
  const [code, setCode] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => onBackupChange(() => setInfo({ ...backupInfo() })), []);
  const mine = recoveryCode();
  return (
    <Card className="p-6">
      <p className="label">Cloud backup</p>
      <p className="mt-2 text-ash">Everything is backed up automatically after each change, with a copy for every day of the last 90. Last backup: <span className="text-chalk">{ago(info.lastAt)}</span>.</p>
      {info.error && <p className="mt-2 text-sm text-caution">{info.error}</p>}
      <p className="label mt-5">Your recovery code</p>
      <p className="typed mt-1 select-all break-all rounded-[14px] bg-white/[0.05] px-3 py-2 text-[14px] text-chalk">{mine}</p>
      <p className="mt-2 text-sm text-smoke">Keep it somewhere safe (a note or a screenshot). On a new phone, enter it below to bring everything back.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Button icon="upload" disabled={busy === 'up'} onClick={async () => { setBusy('up'); const ok = await backupNow(true); setBusy(''); setNote(ok ? 'Backed up.' : 'Could not back up right now; it will retry.'); }}>{busy === 'up' ? 'Backing up…' : 'Back up now'}</Button>
        <Button icon="share" onClick={async () => { try { await navigator.clipboard.writeText(mine); setNote('Code copied.'); } catch { setNote('Select the code and copy it.'); } }}>Copy code</Button>
      </div>
      <label className="mt-5 block">
        <span className="label">Restore from a code</span>
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste a recovery code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          className="mt-2 h-12 w-full rounded-[14px] bg-white/[0.05] px-4 text-chalk shadow-lit placeholder:text-smoke" />
      </label>
      <Button icon="download" className="mt-3 w-full" disabled={!code.trim() || busy === 'down'}
        onClick={async () => { setBusy('down'); setNote(''); try { const b = await fetchBackup(code); onRestore(b.state, code.trim()); setNote(`Found a backup from ${new Date(b.savedAt).toLocaleString()}.`); } catch (e) { setNote(e instanceof Error ? e.message : 'Could not restore.'); } setBusy(''); }}>
        {busy === 'down' ? 'Loading…' : 'Restore'}
      </Button>
      {note && <p className="mt-3 text-sm text-amber" role="status">{note}</p>}
    </Card>
  );
}

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const counts = { sessions: useStore((s) => s.sessions.length), body: useStore((s) => s.body.length) };
  const [pending, setPending] = useState<AppState | null>(null);
  const [error, setError] = useState('');
  const [reset, setReset] = useState(false);
  const [over, setOver] = useState(false);
  const [clearBody, setClearBody] = useState(false);
  const [pick, setPick] = useState('');
  const [msg, setMsg] = useState('');
  const [installable, setInstallable] = useState(canInstall());
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { const off = onInstallChange(() => setInstallable(canInstall())); return () => { off(); }; }, []);

  const set = (k: keyof AppState['settings']) => (v: boolean | number | string) => setState((s) => ({ ...s, settings: { ...s.settings, [k]: v } }));
  const quota = useQuota();
  const day1 = settings.startDate || META.startDate;
  const setDay1 = (d: string) => setState((s) => ({ ...s, settings: { ...s.settings, startDate: d } }));
  /** Back to Day 1: workouts, the session in progress and habit check-offs go; weigh-ins stay unless asked. */
  const startOver = (d: string) => {
    setState((s) => ({ ...s, sessions: [], active: null, habits: {}, body: clearBody ? [] : s.body, settings: { ...s.settings, startDate: d } }));
    try { localStorage.removeItem('tempo.punched'); } catch { /* ignore */ }
    setOver(false); setClearBody(false);
    setMsg(`Fresh start. Day 1 is ${fmtLong(d)}.`);
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tempo-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setMsg('Backup downloaded.');
  };
  const onFile = async (f?: File) => {
    setError('');
    if (!f) return;
    try { setPending(parseState(JSON.parse(await f.text()))); } catch (e) { setError(e instanceof Error ? e.message : 'Could not read that file.'); }
    if (file.current) file.current.value = '';
  };
  return (
    <div>
      <PageHeader eyebrow="N/G12 Iron Room" title="Settings" />
      <div className="mx-auto max-w-3xl space-y-5 px-4 sm:px-8">
        {msg && <p className="typed text-sm text-amber" role="status">{msg}</p>}
        <Card className="divide-y divide-white/5 px-5 py-2">
          <div className="py-3">
            <p className="label">Vibe</p>
            <p className="mt-2 text-sm text-smoke">Cold Open: the blade, the cut, the narrator, red on black and a film grain over everything. Classic: the Iron Room exactly as before. Switch any time; nothing you've logged changes.</p>
            <div className="mt-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label="Vibe">
              {([['cold', 'Cold Open'], ['classic', 'Classic']] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={vibeOf(settings) === v} onClick={() => { set('vibe')(v); if (v === 'cold') setTimeout(() => void vfx('slash', { gain: 0.7 }), 30); }}
                  className={`h-12 rounded-[14px] font-semibold ${vibeOf(settings) === v ? 'bg-chalk text-void' : 'lit-raised text-ash'}`}>{l}</button>
              ))}
            </div>
            <Button variant="secondary" icon="replay" className="mt-3 w-full" onClick={() => { unlockAudio(); replayIntro(); }}>Replay intro</Button>
          </div>
          {vibeOf(settings) === 'cold' && (
            <>
              <Toggle icon="voice" checked={settings.narrator !== false} onChange={(v) => { set('narrator')(v); if (v) setTimeout(() => narrate('set', { gap: 0 }), 60); }} label="Narrator" detail="A calm voice at the door, on sets, records and the finish" />
              <Toggle icon="sound" checked={!!settings.vibeMute} onChange={(v) => set('vibeMute')(v)} label="Mute" detail="Silences the drone, the hits, the ticks and the narrator" />
              <label className={`block py-3 ${settings.vibeMute ? 'opacity-50' : ''}`}>
                <span className="flex items-center justify-between font-semibold">Master volume <span className="tnum text-ash">{Math.round(settings.volume * 100)}%</span></span>
                <input type="range" min={0} max={1} step={0.05} value={settings.volume} disabled={!!settings.vibeMute}
                  onChange={(e) => { const v = Number(e.target.value); unlockAudio(); set('volume')(v); setVolume(v); }}
                  onPointerUp={() => void vfx('click')}
                  className="mt-3 h-11 w-full accent-[#B3121B]" aria-label="Master volume" />
              </label>
            </>
          )}
        </Card>
        <Card className="p-5">
          <p className="label">Your Day 1</p>
          <p className="display retro mt-2 text-[30px] leading-none">{fmtLong(day1)}</p>
          <p className="mt-2 text-sm text-ash">Day 1 runs Upper A, and your weeks run from that weekday. Back from a trip on a Saturday? Make that Saturday Day 1 and the week goes Saturday to Friday.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => { setDay1(todayISO()); setMsg(`Day 1 is today, ${fmtLong(todayISO())}.`); }}>Day 1 is today</Button>
            <label className="lit-raised relative grid h-12 cursor-pointer place-items-center rounded-[14px] px-3 text-sm font-semibold text-chalk">
              Pick a date
              <input type="date" aria-label="Pick your Day 1" className="absolute inset-0 cursor-pointer opacity-0" value={pick || day1}
                onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { setPick(v); setDay1(v); setMsg(`Day 1 is ${fmtLong(v)}.`); } }} />
            </label>
          </div>
          <p className="mt-3 text-[13px] text-smoke">Changing Day 1 keeps everything you have logged.</p>
          <div className="mt-4 border-t border-white/5 pt-4">
            <p className="font-semibold">Start over</p>
            <p className="text-sm text-smoke">Clears your workouts and habit check-offs and puts you back on Day 1. {counts.sessions ? `${counts.sessions} logged session${counts.sessions === 1 ? '' : 's'} on this device.` : 'Nothing logged yet.'}</p>
            <Button variant="secondary" icon="replay" className="mt-3 w-full" onClick={() => setOver(true)}>Start over</Button>
          </div>
        </Card>
        <Card className="divide-y divide-white/5 px-5 py-2">
          <p className="label pb-1 pt-3">Look</p>
          <Toggle icon="eye" checked={settings.clean} onChange={set('clean')} label="Clean mode" detail="No grain, worn paper or texture. Same layout, plain surfaces, a darker backdrop." />
          <div className="py-3">
            <p className="font-semibold">Battery saver</p>
            <p className="text-sm text-smoke">Stops the 3D plates and dumbbell from turning. Auto follows Low Power Mode.</p>
            <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Battery saver">
              {(['auto', 'on', 'off'] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={settings.battery === v} onClick={() => set('battery')(v)}
                  className={`h-12 rounded-[14px] font-semibold capitalize ${settings.battery === v ? 'bg-chalk text-void' : 'lit-raised text-ash'}`}>{v}</button>
              ))}
            </div>
          </div>
          <div className="py-3">
            <p className="font-semibold">Executive layer</p>
            <p className="text-sm text-smoke">Bone business cards, serif figures, chrome edges and a cold gallery light over the Iron Room. Subtle keeps the dark cards.</p>
            <div className="mt-3 grid grid-cols-3 gap-2" role="radiogroup" aria-label="Executive layer">
              {(['off', 'subtle', 'full'] as const).map((v) => (
                <button key={v} type="button" role="radio" aria-checked={execLevel(settings) === v} onClick={() => set('exec')(v)}
                  className={`h-12 rounded-[14px] font-semibold capitalize ${execLevel(settings) === v ? 'bg-chalk text-void' : 'lit-raised text-ash'}`}>{v}</button>
              ))}
            </div>
          </div>
          <Toggle icon="download" checked={settings.dataSaver} onChange={set('dataSaver')} label="Data saver" detail="Smaller images on a slow connection" />
        </Card>
        <Card className="divide-y divide-white/5 px-5 py-2">
          <p className="label pb-1 pt-3">Sound</p>
          <Toggle icon="sound" checked={settings.audio} onChange={(v) => { unlockAudio(); set('audio')(v); if (v) setTimeout(() => cue('stamp'), 60); }} label="Sound" detail="Off by default. Stamps, plates, the coach and the room." />
          <label className={`block py-3 ${settings.audio ? '' : 'opacity-50'}`}>
            <span className="flex items-center justify-between font-semibold">Volume <span className="tnum text-ash">{Math.round(settings.volume * 100)}%</span></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.volume} disabled={!settings.audio}
              onChange={(e) => { const v = Number(e.target.value); set('volume')(v); setVolume(v); }}
              className="mt-3 h-11 w-full accent-[var(--amber)]" aria-label="Volume" />
          </label>
          <Toggle icon="voice" checked={settings.voice} onChange={set('voice')} label="Coach voice" detail="Lower, press, last rep, rest, three-two-one" />
          <Toggle icon="ticks" checked={settings.ticks} onChange={set('ticks')} label="Stopwatch ticks" detail="A tick for each second of the lowering" />
          <Toggle icon="timer" checked={settings.flips} onChange={set('flips')} label="Flip clicks" detail="The split-flap rest clock clicks each second" />
          <Toggle icon="room" checked={settings.ambience} onChange={set('ambience')} label="Room tone" detail="The basement hum, very low" />
          <Toggle icon="vibrate" checked={settings.haptics} onChange={set('haptics')} label="Vibration" detail="Pulses on tempo changes and logged sets (Android; iPhone browsers have no vibration)" />
        </Card>
        <Card className="p-6">
          <p className="label">Exercise demos</p>
          {mwLive() ? (
            <>
              <p className="mt-2 text-ash">Calls used this month</p>
              <p className="display mt-1 text-[44px] leading-none">{quota ? quota.used : '–'}<span className="text-smoke"> / {quota?.limit ?? 1000}</span></p>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/[0.06]"><div className="h-full rounded-full bg-amber" style={{ width: `${Math.min(100, ((quota?.used ?? 0) / (quota?.limit ?? 1000)) * 100)}%` }} /></div>
              <p className="mt-3 text-sm text-smoke">At {quota?.cap ?? 900} the demos switch to form cards until the 1st, so the plan's 1,000 calls are never exceeded. A demo loads only when its exercise is on screen.</p>
            </>
          ) : <p className="mt-2 text-ash">The demo service is not switched on yet, so each exercise shows its form card. See workout/server/mw-worker/DEPLOY.md.</p>}
        </Card>
        <Card className="p-6">
          <p className="label">Your data</p>
          <p className="mt-2 text-ash">On this device: {counts.sessions} sessions, {counts.body} body entries. Also backed up to the cloud automatically (below).</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Button icon="download" onClick={exportJson}>Export JSON</Button>
            <Button icon="upload" onClick={() => file.current?.click()}>Import JSON</Button>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          {error && <p className="mt-3 text-sm text-caution" role="alert">{error}</p>}
        </Card>
        <CloudBackup onRestore={(st, code) => { setPending(st); if (code !== recoveryCode()) adoptCode(code); }} />
        <Card className="p-6">
          <p className="label">Install</p>
          <p className="mt-2 text-ash">{isStandalone() ? 'Installed. Works fully offline.' : 'Add N/G12 Iron Room to your home screen. It works offline in the gym.'}</p>
          {installable ? <Button variant="primary" icon="install" className="mt-4" onClick={install}>Install app</Button>
            : !isStandalone() && <p className="mt-2 text-sm text-smoke">iPhone: Share, then Add to Home Screen. Android: menu, then Install app.</p>}
        </Card>
        <Card className="p-5 text-sm text-ash">
          <p className="label mb-2">Credits &amp; legal</p>
          <p>Exercise data and videos provided by MuscleWiki.com. Demo videos stream from <a className="hit tall underline underline-offset-4" href="https://musclewiki.com" target="_blank" rel="noreferrer">musclewiki.com</a> and are never stored by this app.</p>
          <p className="mt-2">Textures and lighting from Poly Haven (CC0). Fonts: Big Shoulders, Special Elite, Instrument Sans (SIL Open Font License). The illustrated athlete, the room, the props and the sounds are original, made for Tempo.</p>
        </Card>
        <Card className="p-5 text-sm text-ash">
          <p className="label mb-2">Program</p>
          <p>Day 1 {fmtLong(day1)} · {META.weeks} weeks · dumbbells to {META.maxDumbbell} lb in {META.increment} lb steps · incline walk {META.incline.gradePct}% at {META.incline.mph} mph · 3 s lowering on every lift, stop 1 to 2 reps short of failure.</p>
        </Card>
        <Button variant="danger" icon="alert" className="w-full" onClick={() => setReset(true)}>Erase all data</Button>
      </div>

      <Sheet open={!!pending} onClose={() => setPending(null)} title="Import backup">
        {pending && (
          <>
            <p className="text-ash">This file has {pending.sessions.length} sessions and {pending.body.length} body entries.</p>
            <div className="mt-5 grid gap-3">
              <Button variant="primary" onClick={() => { replaceState(mergeStates(getState(), pending)); setPending(null); setMsg('Backup merged.'); }}>Merge with my data</Button>
              <Button variant="secondary" onClick={() => { replaceState({ ...pending, settings: getState().settings }); setPending(null); setMsg('Data replaced from backup.'); }}>Replace my data</Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={over} onClose={() => setOver(false)} title="Start over?">
        <p className="text-ash">Your workouts, the session in progress and habit check-offs are cleared, so you are back on Day 1. Settings stay.</p>
        <label className="mt-4 flex min-h-[48px] items-center gap-3 text-ash">
          <input type="checkbox" className="h-5 w-5 accent-[#FF8A33]" checked={clearBody} onChange={(e) => setClearBody(e.target.checked)} />
          Also clear my weigh-ins ({counts.body})
        </label>
        <div className="mt-5 grid gap-3">
          <Button variant="primary" onClick={() => startOver(todayISO())}>Start over, Day 1 is today</Button>
          <Button variant="secondary" onClick={() => startOver(day1)}>Start over, keep Day 1 on {fmtLong(day1)}</Button>
          <Button onClick={() => setOver(false)}>Cancel</Button>
        </div>
      </Sheet>
      <Sheet open={reset} onClose={() => setReset(false)} title="Erase everything?">
        <p className="text-ash">Deletes every session, body entry and habit on this device. Export first if you want a copy.</p>
        <div className="mt-5 flex gap-3">
          <Button className="flex-1" onClick={() => setReset(false)}>Cancel</Button>
          <Button variant="danger" className="flex-1" onClick={() => { replaceState(emptyState()); setReset(false); setMsg('All data erased.'); }}><Icon name="close" size={18} />Erase</Button>
        </div>
      </Sheet>
    </div>
  );
}
