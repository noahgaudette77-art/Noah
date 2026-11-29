import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { Button, Card, Label, ListRow, SegmentedControl, Sheet, Toggle, toast } from '../components/ui';
import { META } from '../data/program';
import { fmtLong, todayISO } from '../logic/dates';
import { type AppState, emptyState, mergeStates, parseState } from '../logic/storage';
import { getState, replaceState, setState, useStore } from '../logic/store';
import { canInstall, install, isStandalone, onInstallChange } from '../lib/install';
import { setVolume, unlockAudio, cue } from '../lib/audio';
import { mwLive, useQuota } from '../lib/mw';
import { fmtCount, fmtInt } from '../lib/format';
import { APP_VERSION, BUILD_DATE, applyUpdate, checkForUpdate, onUpdateChange, updateWaiting } from '../lib/version';

/** A settings group (HIG grouped list): a section label, rows on one card, an optional footnote. */
function Group({ label, children, footer }: { label: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <section aria-label={label}>
      <Label as="h2" className="mb-2 px-1 !text-ash">{label}</Label>
      <Card as="div" className="rows overflow-hidden px-4 [&>.row]:px-0">{children}</Card>
      {footer && <p className="t-caption mt-2 px-1 text-ash">{footer}</p>}
    </section>
  );
}
const lead = (icon: IconName) => <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[var(--r-s)] bg-white/[0.05] text-ash"><Icon name={icon} size={20} /></span>;

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const counts = { sessions: useStore((s) => s.sessions.length), body: useStore((s) => s.body.length) };
  const [pending, setPending] = useState<AppState | null>(null);
  const [reset, setReset] = useState(false);
  const [over, setOver] = useState(false);
  const [clearBody, setClearBody] = useState(false);
  const [installable, setInstallable] = useState(canInstall());
  const [waiting, setWaiting] = useState(updateWaiting());
  const [checking, setChecking] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { const off = onInstallChange(() => setInstallable(canInstall())); return () => { off(); }; }, []);
  useEffect(() => onUpdateChange(() => setWaiting(updateWaiting())), []);

  const set = (k: keyof AppState['settings']) => (v: boolean | number | string) => setState((s) => ({ ...s, settings: { ...s.settings, [k]: v } }));
  const quota = useQuota();
  const day1 = settings.startDate || META.startDate;
  const setDay1 = (d: string) => setState((s) => ({ ...s, settings: { ...s.settings, startDate: d } }));
  /** Back to Day 1: workouts, the session in progress and habit check-offs go; weigh-ins stay unless asked. */
  const startOver = (d: string) => {
    setState((s) => ({ ...s, sessions: [], active: null, habits: {}, body: clearBody ? [] : s.body, settings: { ...s.settings, startDate: d } }));
    try { localStorage.removeItem('tempo.punched'); } catch { /* ignore */ }
    setOver(false); setClearBody(false);
    toast(`Fresh start. Day 1 is ${fmtLong(d)}.`);
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tempo-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    toast('Backup downloaded.');
  };
  const onFile = async (f?: File) => {
    if (!f) return;
    try { setPending(parseState(JSON.parse(await f.text()))); } catch (e) { toast(e instanceof Error ? e.message : 'Could not read that file.'); }
    if (file.current) file.current.value = '';
  };
  const check = async () => { setChecking(true); const w = await checkForUpdate(); setChecking(false); if (!w) toast('Tempo is up to date.'); };
  return (
    <div>
      <PageHeader title="Settings" back="/" />
      <div className="gutter mx-auto max-w-2xl space-y-6">
        <Group label="Program" footer="Day 1 runs Upper A and your weeks run from that weekday. Moving it keeps everything you have logged.">
          <label className="row press-row relative cursor-pointer">
            {lead('week')}
            <span className="flex-1 font-semibold">Day 1</span>
            <span className="t-caption text-ash">{fmtLong(day1)}</span>
            <Icon name="chevR" size={18} className="text-smoke" />
            <input type="date" aria-label="Day 1" className="absolute inset-0 cursor-pointer opacity-0" value={day1}
              onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { setDay1(v); toast(`Day 1 is ${fmtLong(v)}.`); } }} />
          </label>
          {day1 !== todayISO() && <ListRow leading={lead('today')} title="Make today Day 1" chevron={false} onClick={() => { setDay1(todayISO()); toast(`Day 1 is today, ${fmtLong(todayISO())}.`); }} />}
          <ListRow leading={lead('replay')} title="Start over" detail={counts.sessions ? `Clears ${fmtCount(counts.sessions, 'logged session')}` : 'Nothing logged yet'} onClick={() => setOver(true)} />
        </Group>

        <Group label="Look">
          <Toggle icon="eye" checked={settings.clean} onChange={set('clean')} label="Clean mode" detail="Plain surfaces, no grain or texture" />
          <div className="py-3">
            <p className="font-semibold">Battery saver</p>
            <p className="t-caption text-smoke">Stops the 3D dumbbell turning. Auto follows Low Power Mode.</p>
            <SegmentedControl className="mt-3" label="Battery saver" value={settings.battery} onChange={(v) => set('battery')(v)}
              options={[{ value: 'auto', label: 'Auto' }, { value: 'on', label: 'On' }, { value: 'off', label: 'Off' }] as const} />
          </div>
          <Toggle icon="download" checked={settings.dataSaver} onChange={set('dataSaver')} label="Data saver" detail="Smaller images on a slow connection" />
        </Group>

        <Group label="Sound and haptics" footer="iPhone browsers do not support vibration.">
          <Toggle icon="sound" checked={settings.audio} onChange={(v) => { unlockAudio(); set('audio')(v); if (v) setTimeout(() => cue('stamp'), 60); }} label="Sound" detail="Off by default" />
          <label className={`block py-3 ${settings.audio ? '' : 'opacity-40'}`}>
            <span className="flex items-center justify-between font-semibold">Volume <span className="t-caption tnum text-ash">{Math.round(settings.volume * 100)}%</span></span>
            <input type="range" min={0} max={1} step={0.05} value={settings.volume} disabled={!settings.audio}
              onChange={(e) => { const v = Number(e.target.value); set('volume')(v); setVolume(v); }}
              className="mt-2 h-11 w-full accent-[var(--amber)]" aria-label="Volume" />
          </label>
          <Toggle icon="voice" checked={settings.voice} onChange={set('voice')} label="Coach voice" detail="Lower, press, last rep, rest, three-two-one" />
          <Toggle icon="ticks" checked={settings.ticks} onChange={set('ticks')} label="Tempo ticks" detail="A tick for each second of the lowering" />
          <Toggle icon="timer" checked={settings.flips} onChange={set('flips')} label="Rest clock clicks" detail="A click each second of rest" />
          <Toggle icon="room" checked={settings.ambience} onChange={set('ambience')} label="Room tone" detail="A very low hum" />
          <Toggle icon="vibrate" checked={settings.haptics} onChange={set('haptics')} label="Vibration" detail="On tempo changes and logged sets" />
        </Group>

        <Group label="Exercise demos" footer={mwLive() ? `At ${fmtInt(quota?.cap ?? 900)} calls the demos switch to form cards until the 1st, so the plan's limit is never exceeded.` : 'The demo service is off, so each exercise shows its form card.'}>
          <ListRow leading={lead('film')} title="Demo calls this month" value={!mwLive() ? 'Off' : quota ? `${fmtInt(quota.used)} of ${fmtInt(quota.limit)}` : 'Not available offline'} />
        </Group>

        <Group label="Your data" footer={`Stored only on this device: ${fmtCount(counts.sessions, 'session')}, ${fmtCount(counts.body, 'weigh-in')}.`}>
          <ListRow leading={lead('download')} title="Export backup" onClick={exportJson} chevron={false} />
          <ListRow leading={lead('upload')} title="Import backup" onClick={() => file.current?.click()} chevron={false} />
          <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
          {installable
            ? <ListRow leading={lead('install')} title="Install app" detail="Works offline in the gym" onClick={install} chevron={false} />
            : <ListRow leading={lead('install')} title={isStandalone() ? 'Installed' : 'Add to Home Screen'} detail={isStandalone() ? 'Works fully offline' : 'iPhone: Share, then Add to Home Screen'} />}
        </Group>

        <Group label="About">
          <ListRow leading={lead('info')} title="Version" value={`${APP_VERSION}${BUILD_DATE ? ` · ${BUILD_DATE}` : ''}`} />
          {waiting
            ? <ListRow leading={lead('replay')} title="Update available" detail="Reloads into the new version" onClick={applyUpdate} chevron={false} trailing={<span className="font-semibold text-amber-core">Update</span>} />
            : <ListRow leading={lead('replay')} title={checking ? 'Checking…' : 'Check for updates'} onClick={checking ? undefined : check} chevron={false} />}
          <div className="t-caption space-y-2 py-3 text-ash">
            <p>Exercise data and videos provided by MuscleWiki.com. Demo videos stream from <a className="inline-flex min-h-[44px] items-center underline underline-offset-4" href="https://musclewiki.com" target="_blank" rel="noreferrer">musclewiki.com</a> and are never stored by this app.</p>
            <p>Textures from Poly Haven (CC0). Fonts: Big Shoulders, Special Elite, Instrument Sans (SIL Open Font License). The room, props and sounds are original, made for Tempo.</p>
            <p>{META.weeks} weeks · dumbbells to {META.maxDumbbell} lb in {META.increment} lb steps · incline walk {META.incline.gradePct}% at {META.incline.mph} mph · 3 s lowering, stop 1 to 2 reps short of failure.</p>
          </div>
        </Group>

        <Card as="div" className="overflow-hidden">
          <ListRow title={<span className="text-[#FFB59A]">Erase all data</span>} onClick={() => setReset(true)} chevron={false} />
        </Card>
      </div>

      <Sheet open={!!pending} onClose={() => setPending(null)} title="Import backup">
        {pending && (
          <>
            <p className="text-ash">This file has {fmtCount(pending.sessions.length, 'session')} and {fmtCount(pending.body.length, 'weigh-in')}.</p>
            <div className="mt-5 grid gap-3">
              <Button variant="primary" onClick={() => { replaceState(mergeStates(getState(), pending)); setPending(null); toast('Backup merged.'); }}>Merge with my data</Button>
              <Button variant="secondary" onClick={() => { replaceState({ ...pending, settings: getState().settings }); setPending(null); toast('Data replaced from backup.'); }}>Replace my data</Button>
            </div>
          </>
        )}
      </Sheet>
      <Sheet open={over} onClose={() => setOver(false)} title="Start over?">
        <p className="text-ash">Your workouts, the session in progress and habit check-offs are cleared, so you are back on Day 1. Settings stay.</p>
        <label className="mt-4 flex min-h-[48px] items-center gap-3 text-ash">
          <input type="checkbox" className="h-5 w-5 accent-[#F07F3C]" checked={clearBody} onChange={(e) => setClearBody(e.target.checked)} />
          Also clear my weigh-ins ({fmtInt(counts.body)})
        </label>
        <div className="mt-5 grid gap-3">
          <Button variant="primary" onClick={() => startOver(todayISO())}>Start over, Day 1 is today</Button>
          <Button variant="secondary" onClick={() => startOver(day1)}>Start over, keep Day 1 on {fmtLong(day1)}</Button>
          <Button variant="tertiary" onClick={() => setOver(false)}>Cancel</Button>
        </div>
      </Sheet>
      <Sheet open={reset} onClose={() => setReset(false)} title="Erase everything?">
        <p className="text-ash">Deletes every session, weigh-in and habit on this device. Export a backup first if you want a copy.</p>
        <div className="mt-5 grid grid-cols-2 gap-3">
          <Button onClick={() => setReset(false)}>Cancel</Button>
          <Button variant="danger" onClick={() => { replaceState(emptyState()); setReset(false); toast('All data erased.'); }}>Erase</Button>
        </div>
      </Sheet>
    </div>
  );
}
