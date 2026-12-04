import { useEffect, useRef, useState } from 'react';
import { PageHeader } from '../components/Shell';
import { Button, Card, Sheet, Toggle } from '../components/ui';
import { META } from '../data/program';
import { fmtLong, todayISO } from '../logic/dates';
import { type AppState, emptyState, mergeStates, parseState, vibeOf } from '../logic/storage';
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
    <Card className="p-5">
      <p className="t-heading">Cloud backup</p>
      <p className="t-body-2 mt-2 text-concrete">Everything is backed up automatically after each change, with a copy for every day of the last 90. Last backup: <span className="text-bone">{ago(info.lastAt)}</span>.</p>
      {info.error && <p className="t-body-2 mt-2 text-cut">{info.error}</p>}
      <p className="t-label mt-5">Your recovery code</p>
      <p className="control t-data mt-2 select-all break-all rounded-s px-3 py-2.5 text-bone">{mine}</p>
      <p className="t-body-2 mt-2 text-dim">Keep it somewhere safe (a note or a screenshot). On a new phone, enter it below to bring everything back.</p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Button icon="upload" disabled={busy === 'up'} onClick={async () => { setBusy('up'); const ok = await backupNow(true); setBusy(''); setNote(ok ? 'Backed up.' : 'Could not back up right now; it will retry.'); }}>{busy === 'up' ? 'Backing up…' : 'Back up now'}</Button>
        <Button icon="share" onClick={async () => { try { await navigator.clipboard.writeText(mine); setNote('Code copied.'); } catch { setNote('Select the code and copy it.'); } }}>Copy code</Button>
      </div>
      <label className="mt-5 block">
        <span className="t-label">Restore from a code</span>
        <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste a recovery code" autoCapitalize="off" autoCorrect="off" spellCheck={false}
          className="field mt-2" />
      </label>
      <Button icon="download" className="mt-3 w-full" disabled={!code.trim() || busy === 'down'}
        onClick={async () => { setBusy('down'); setNote(''); try { const b = await fetchBackup(code); onRestore(b.state, code.trim()); setNote(`Found a backup from ${new Date(b.savedAt).toLocaleString()}.`); } catch (e) { setNote(e instanceof Error ? e.message : 'Could not restore.'); } setBusy(''); }}>
        {busy === 'down' ? 'Loading…' : 'Restore'}
      </Button>
      {note && <p className="t-body-2 mt-3 text-concrete" role="status">{note}</p>}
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
      <PageHeader title="Settings" />
      <div className="gutter mx-auto max-w-3xl space-y-4">
        {msg && <p className="control arrive rounded-s px-4 py-2.5 text-[14px] font-medium text-bone" role="status">{msg}</p>}
        <Card className="divide-y divide-line px-5 py-2">
          <div className="py-3">
            <p className="t-heading">Intro and sound</p>
            <p className="t-body-2 mt-1 text-dim">Full: a short intro each morning, the narrator, and sound on every set and rest. Quiet: straight to Today, no narrator. Switch any time; nothing you've logged changes.</p>
            <div className="seg mt-3" role="radiogroup" aria-label="Intro and sound">
              {([['cold', 'Full'], ['classic', 'Quiet']] as const).map(([v, l]) => (
                <button key={v} type="button" role="radio" aria-checked={vibeOf(settings) === v} onClick={() => { set('vibe')(v); if (v === 'cold') setTimeout(() => void vfx('slash', { gain: 0.7 }), 30); }}
                  className="seg-item press">{l}</button>
              ))}
            </div>
            <Button variant="secondary" icon="replay" className="mt-3 w-full" onClick={() => { unlockAudio(); replayIntro(); }}>Replay intro</Button>
          </div>
          {vibeOf(settings) === 'cold' && (
            <>
              <Toggle icon="voice" checked={settings.narrator !== false} onChange={(v) => { set('narrator')(v); if (v) setTimeout(() => narrate('set', { gap: 0 }), 60); }} label="Narrator" detail="A calm voice at the door, on sets, records and the finish" />
              <Toggle icon="sound" checked={!!settings.vibeMute} onChange={(v) => set('vibeMute')(v)} label="Mute" detail="Silences the entrance, the hits, the ticks and the narrator" />
              <label className={`block py-3 ${settings.vibeMute ? 'opacity-50' : ''}`}>
                <span className="flex items-center justify-between font-medium">Master volume <span className="t-data text-concrete">{Math.round(settings.volume * 100)}%</span></span>
                <input type="range" min={0} max={1} step={0.05} value={settings.volume} disabled={!!settings.vibeMute}
                  onChange={(e) => { const v = Number(e.target.value); unlockAudio(); set('volume')(v); setVolume(v); }}
                  onPointerUp={() => void vfx('click')}
                  className="mt-1 h-11 w-full" aria-label="Master volume" />
              </label>
            </>
          )}
        </Card>
        <Card className="p-5">
          <p className="t-label">Your Day 1</p>
          <p className="t-display-3 mt-1">{fmtLong(day1)}</p>
          <p className="t-body-2 mt-2 text-concrete">Day 1 runs Upper A, and your weeks run from that weekday. Back from a trip on a Saturday? Make that Saturday Day 1 and the week goes Saturday to Friday.</p>
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={() => { setDay1(todayISO()); setMsg(`Day 1 is today, ${fmtLong(todayISO())}.`); }}>Day 1 is today</Button>
            <label className="btn btn-secondary relative cursor-pointer">
              Pick a date
              <input type="date" aria-label="Pick your Day 1" className="absolute inset-0 cursor-pointer opacity-0" value={pick || day1}
                onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { setPick(v); setDay1(v); setMsg(`Day 1 is ${fmtLong(v)}.`); } }} />
            </label>
          </div>
          <p className="t-label mt-3 text-dim">Changing Day 1 keeps everything you have logged.</p>
          <div className="mt-4 border-t border-line pt-4">
            <p className="font-semibold">Start over</p>
            <p className="t-body-2 mt-0.5 text-dim">Clears your workouts and habit check-offs and puts you back on Day 1. {counts.sessions ? `${counts.sessions} logged session${counts.sessions === 1 ? '' : 's'} on this device.` : 'Nothing logged yet.'}</p>
            <Button variant="destructive" className="mt-3 w-full" onClick={() => setOver(true)}>Start over</Button>
          </div>
        </Card>
        <Card className="divide-y divide-line px-5 py-2">
          <p className="t-heading pb-2 pt-3">Sound and feel</p>
          <Toggle icon="sound" checked={settings.audio} onChange={(v) => { unlockAudio(); set('audio')(v); if (v) setTimeout(() => cue('stamp'), 60); }} label="Sound" detail="Off by default. The coach, the clicks and the room." />
          <label className={`block py-3 ${settings.audio ? '' : 'opacity-50'}`}>
            <span className="flex items-center justify-between font-medium">Volume <span className="t-data text-concrete">{Math.round(settings.volume * 100)}%</span></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.volume} disabled={!settings.audio}
              onChange={(e) => { const v = Number(e.target.value); set('volume')(v); setVolume(v); }}
              className="mt-1 h-11 w-full" aria-label="Volume" />
          </label>
          <Toggle icon="voice" checked={settings.voice} onChange={set('voice')} label="Coach voice" detail="Lower, press, last rep, rest, three-two-one" />
          <Toggle icon="ticks" checked={settings.ticks} onChange={set('ticks')} label="Stopwatch ticks" detail="A tick for each second of the lowering" />
          <Toggle icon="timer" checked={settings.flips} onChange={set('flips')} label="Rest clicks" detail="A soft click each second of rest" />
          <Toggle icon="room" checked={settings.ambience} onChange={set('ambience')} label="Room tone" detail="A low hum under everything" />
          <Toggle icon="download" checked={settings.dataSaver} onChange={set('dataSaver')} label="Data saver" detail="Smaller images on a slow connection" />
          <Toggle icon="vibrate" checked={settings.haptics} onChange={set('haptics')} label="Vibration" detail="Pulses on tempo changes and logged sets (Android; iPhone browsers have no vibration)" />
        </Card>
        <Card className="p-5">
          <p className="t-heading">Exercise demos</p>
          {mwLive() ? (
            <>
              <p className="t-label mt-3">Calls used this month</p>
              <p className="t-numeral-2 mt-1.5">{quota ? quota.used : '–'}<span className="text-dim"> / {quota?.limit ?? 1000}</span></p>
              <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-bone/[0.12]"><div className="h-full rounded-full bg-bone" style={{ width: `${Math.min(100, ((quota?.used ?? 0) / (quota?.limit ?? 1000)) * 100)}%` }} /></div>
              <p className="t-body-2 mt-3 text-dim">At {quota?.cap ?? 900} the demos switch to form cards until the 1st, so the plan's 1,000 calls are never exceeded. A demo loads only when its exercise is on screen.</p>
            </>
          ) : <p className="t-body-2 mt-2 text-concrete">The demo service is not switched on yet, so each exercise shows its form card. See workout/server/mw-worker/DEPLOY.md.</p>}
        </Card>
        <Card className="p-5">
          <p className="t-heading">Your data</p>
          <p className="t-body-2 mt-2 text-concrete">On this device: {counts.sessions} sessions, {counts.body} body entries. Also backed up to the cloud automatically (below).</p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <Button icon="download" onClick={exportJson}>Export JSON</Button>
            <Button icon="upload" onClick={() => file.current?.click()}>Import JSON</Button>
            <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
          </div>
          {error && <p className="t-body-2 mt-3 text-cut" role="alert">{error}</p>}
        </Card>
        <CloudBackup onRestore={(st, code) => { setPending(st); if (code !== recoveryCode()) adoptCode(code); }} />
        <Card className="p-5">
          <p className="t-heading">Install</p>
          <p className="t-body-2 mt-2 text-concrete">{isStandalone() ? 'Installed. Works fully offline.' : 'Add N/G12 Iron Room to your home screen. It works offline in the gym.'}</p>
          {installable ? <Button variant="primary" icon="install" className="mt-4" onClick={install}>Install app</Button>
            : !isStandalone() && <p className="t-body-2 mt-2 text-dim">iPhone: Share, then Add to Home Screen. Android: menu, then Install app.</p>}
        </Card>
        <Card className="t-body-2 p-5 text-concrete">
          <p className="t-heading mb-2 text-bone">Credits and legal</p>
          <p>Exercise data and videos provided by MuscleWiki.com. Demo videos stream from <a className="hit xtall underline underline-offset-4" href="https://musclewiki.com" target="_blank" rel="noreferrer">musclewiki.com</a> and are never stored by this app.</p>
          <p className="mt-2">Type: Bodoni Moda, Instrument Sans and Martian Mono (SIL Open Font License); the TV uses Big Shoulders, Special Elite, VT323 and Mr Dafoe. The narrator, sounds and music are original, made for this app with ElevenLabs.</p>
        </Card>
        <Card className="t-body-2 p-5 text-concrete">
          <p className="t-heading mb-2 text-bone">Program</p>
          <p>Day 1 {fmtLong(day1)} · {META.weeks} weeks · dumbbells to {META.maxDumbbell} lb in {META.increment} lb steps · incline walk {META.incline.gradePct}% at {META.incline.mph} mph · 3 s lowering on every lift, stop 1 to 2 reps short of failure.</p>
        </Card>
        <Button variant="destructive" className="w-full" onClick={() => setReset(true)}>Erase all data</Button>
      </div>

      <Sheet open={!!pending} onClose={() => setPending(null)} title="Import backup">
        {pending && (
          <>
            <p className="text-concrete">This file has {pending.sessions.length} sessions and {pending.body.length} body entries.</p>
            <div className="mt-5 grid gap-3">
              <Button variant="primary" onClick={() => { replaceState(mergeStates(getState(), pending)); setPending(null); setMsg('Backup merged.'); }}>Merge with my data</Button>
              <Button variant="secondary" onClick={() => { replaceState({ ...pending, settings: getState().settings }); setPending(null); setMsg('Data replaced from backup.'); }}>Replace my data</Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={over} onClose={() => setOver(false)} title="Start over?">
        <p className="text-concrete">Your workouts, the session in progress and habit check-offs are cleared, so you are back on Day 1. Settings stay.</p>
        <label className="mt-4 flex min-h-[48px] items-center gap-3 text-concrete">
          <input type="checkbox" className="h-5 w-5" checked={clearBody} onChange={(e) => setClearBody(e.target.checked)} />
          Also clear my weigh-ins ({counts.body})
        </label>
        <div className="mt-5 grid gap-3">
          <Button variant="destructive" confirm onClick={() => startOver(todayISO())}>Start over, Day 1 is today</Button>
          <Button variant="destructive" onClick={() => startOver(day1)}>Start over, keep Day 1 on {fmtLong(day1)}</Button>
          <Button variant="quiet" onClick={() => setOver(false)}>Cancel</Button>
        </div>
      </Sheet>
      <Sheet open={reset} onClose={() => setReset(false)} title="Erase everything?">
        <p className="text-concrete">Deletes every session, body entry and habit on this device. Export first if you want a copy.</p>
        <div className="mt-5 flex gap-3">
          <Button className="flex-1" onClick={() => setReset(false)}>Cancel</Button>
          <Button variant="destructive" confirm className="flex-1" onClick={() => { replaceState(emptyState()); setReset(false); setMsg('All data erased.'); }}>Erase</Button>
        </div>
      </Sheet>
    </div>
  );
}
