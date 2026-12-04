// SETTINGS (DESIGN.md sections 4, 7 and 8; taste board row 24). Quiet and grouped: four titled groups of plates,
// every line one row (Row below), then a destructive zone set apart at the end. The signature is the vibe, the one
// sound model and haptics, done properly. Styles: src/screens/settings.css (.st-*).
//
// Presentation only. Data, backup, restore, start over, erase, import, export and Day 1 run through the same
// handlers this page always had. Sound is read through soundModel() and written only through soundPatch.*
// (src/lib/sound.ts), so the older stored fields of a pair always agree. Every press already ticks and taps by
// itself (src/motion/press.ts); a switch plays its own on and off.
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'framer-motion';
import { type CSSProperties, type HTMLAttributes, type KeyboardEvent, type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { version } from '../../package.json';
import { ambient } from '../ambient';
import { replayIntro } from '../components/ColdOpen';
import { Icon, type IconName } from '../components/Icon';
import { PageHeader } from '../components/Shell';
import { useOnline } from '../components/states';
import { Button, Sheet } from '../components/ui';
import { META } from '../data/program';
import { setVolume, unlockAudio } from '../lib/audio';
import { adoptCode, backupInfo, backupNow, fetchBackup, onBackupChange, recoveryCode } from '../lib/backup';
import { canInstall, install, isStandalone, onInstallChange } from '../lib/install';
import { mwLive, useQuota } from '../lib/mw';
import { soundModel, soundPatch } from '../lib/sound';
import { narrate, vfx } from '../lib/vibe';
import { fmtLong, fmtShort, todayISO } from '../logic/dates';
import { type AppState, type Settings as Prefs, type Vibe, emptyState, mergeStates, parseState, vibeOf } from '../logic/storage';
import { getState, replaceState, setState, useStore } from '../logic/store';
import { haptic, hapticEngine } from '../motion/haptics';
import { useAfterCut } from '../motion/route';
import { spring } from '../motion/tokens';
import './settings.css';

const patch = (p: Partial<Prefs>) => setState((s) => ({ ...s, settings: { ...s.settings, ...p } }));
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** "a, b and c", leaving out the empty ones, as a sentence */
const sentence = (xs: (string | false | 0 | null | undefined)[]) => {
  const w = xs.filter(Boolean) as string[];
  const s = w.length <= 1 ? (w[0] ?? '') : `${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}`;
  return `${s.charAt(0).toUpperCase()}${s.slice(1)}.`;
};

/** A moment as this phone reads it: "Dec 13", "9:41 PM". */
const day = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const clock = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
/** When the last backup landed, said plainly. */
const ago = (iso?: string) => {
  if (!iso) return '';
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `on ${day(new Date(iso))}`;
};

// ---------------------------------------------------------------------------------------------------------------
// The row: one component for every line on the page
// ---------------------------------------------------------------------------------------------------------------

type RowProps = {
  /** the glyph in the 32 px well. Leave it out for a line that belongs to the one above: indented, no well. */
  icon?: IconName;
  label: ReactNode;
  /** one line under the label */
  help?: ReactNode;
  /** the help line as news: `cut` when something failed, `core` when something just went right */
  tone?: 'cut' | 'core';
  /** a switch: the whole row is the switch */
  on?: boolean;
  onToggle?: (on: boolean) => void;
  /** an action: the whole row is the button */
  onPress?: () => void;
  /** the right-hand side: a value, a control, a chevron */
  end?: ReactNode;
  /** a second control beside a switch (a Test): the row is then no longer one button, the switch is its own */
  aside?: ReactNode;
  /** the help line runs under `end` too (a control too wide to share its line) */
  wide?: boolean;
  disabled?: boolean;
  /** a block under the words (a code, a pair of buttons, a list) */
  children?: ReactNode;
  className?: string;
} & Omit<HTMLAttributes<HTMLElement>, 'onToggle' | 'children'>;

/**
 * 56 px for a label and its control, 72 px with one line of help. A 20 px glyph in a 32 px well on the left, the
 * control on the right, a hairline from the text column to the next row. A switch row and an action row are one
 * button, edge to edge; everything else is a plain row whose controls are their own.
 */
function Row({ icon, label, help, tone, on, onToggle, onPress, end, aside, wide, disabled, children, className = '', ...rest }: RowProps) {
  const id = useId();
  const cls = `st-row${help ? ' has-help' : ''}${icon ? '' : ' is-sub'}${wide ? ' is-wide' : ''}${children ? ' has-more' : ''}${on ? ' is-on' : ''}${className ? ` ${className}` : ''}`;
  const parts = (
    <>
      <span className={`st-well${icon ? '' : ' is-empty'}`} aria-hidden="true">{icon && <Icon name={icon} size={20} />}</span>
      <span className="st-label" id={`${id}l`}>{label}</span>
      {help ? <span className={`st-help${tone ? ` is-${tone}` : ''}`} id={`${id}h`}>{help}</span> : null}
    </>
  );
  const named = { 'aria-labelledby': `${id}l`, 'aria-describedby': help ? `${id}h` : undefined };
  if (onToggle && aside) {
    return (
      <div className={`${cls}${disabled ? ' is-off' : ''}`} {...rest}>
        {parts}
        <div className="st-end st-aside">
          {aside}
          <button type="button" role="switch" aria-checked={!!on} disabled={disabled} onClick={() => onToggle(!on)} className="st-switch" {...named}>
            <span className="toggle"><span className="toggle-knob" /></span>
          </button>
        </div>
      </div>
    );
  }
  if (onToggle) {
    return (
      <button type="button" role="switch" aria-checked={!!on} disabled={disabled} onClick={() => onToggle(!on)} className={`${cls} press-row`} {...named} {...rest}>
        {parts}
        <span className="toggle st-end" aria-hidden="true"><span className="toggle-knob" /></span>
      </button>
    );
  }
  if (onPress) {
    return (
      <button type="button" disabled={disabled} onClick={onPress} className={`${cls} press-row`} {...named} {...rest}>
        {parts}
        {end ? <span className="st-end" aria-hidden="true">{end}</span> : null}
      </button>
    );
  }
  return (
    <div className={cls} {...rest}>
      {parts}
      {end ? <div className="st-end">{end}</div> : null}
      {children ? <div className="st-more">{children}</div> : null}
    </div>
  );
}

/** A titled group: an 18 px heading and its plates. */
function Group({ id, title, children, foot }: { id: string; title: string; children: ReactNode; foot?: ReactNode }) {
  return (
    <section className="st-group" aria-labelledby={`st-${id}`} data-group={id}>
      <h2 id={`st-${id}`} className="st-title t-heading">{title}</h2>
      {children}
      {foot}
    </section>
  );
}

/**
 * Two choices on an iron track. The bone thumb slides on spring.sheet (near-critically damped: it never overshoots
 * its track), and the ink words ride inside it, moved back by exactly as far as the thumb moved forward: the words
 * never move, the light passes over them. Both read one motion value, so they move in the same frame. Arrow keys
 * move the choice. Reduced motion: the thumb is simply there.
 */
function Choice<T extends string>({ value, options, onChange, label, labelledBy, className = '' }:
  { value: T; options: readonly (readonly [T, string])[]; onChange: (v: T) => void; label?: string; labelledBy?: string; className?: string }) {
  const reduce = useReducedMotion();
  const at = Math.max(0, options.findIndex(([v]) => v === value));
  const go = (i: number, el: HTMLElement | null) => {
    const next = options[(i + options.length) % options.length][0];
    if (next !== value) onChange(next);
    (el?.querySelector(`[data-i="${(i + options.length) % options.length}"]`) as HTMLElement | null)?.focus();
  };
  const key = (e: KeyboardEvent<HTMLDivElement>) => {
    const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!d) return;
    e.preventDefault();
    go(at + d, e.currentTarget);
  };
  const pos = useMotionValue(at);
  useEffect(() => { const run = animate(pos, at, reduce ? { duration: 0 } : spring.sheet); return () => run.stop(); }, [at, reduce, pos]);
  const thumbX = useTransform(pos, (v) => `${v * 100}%`);
  const inkX = useTransform(pos, (v) => `${(-v * 100) / options.length}%`);
  return (
    <div className={`seg st-seg ${className}`} role="radiogroup" aria-label={label} aria-labelledby={labelledBy} onKeyDown={key}
      style={{ '--n': options.length } as CSSProperties}>
      {options.map(([v, l], i) => (
        <button key={v} type="button" role="radio" aria-checked={v === value} tabIndex={v === value ? 0 : -1} data-i={i}
          className="seg-item st-seg-item" onClick={() => { if (v !== value) onChange(v); }}>
          {l}
        </button>
      ))}
      <motion.span className="st-seg-thumb" aria-hidden="true" style={{ x: thumbX }}>
        <motion.span className="st-seg-ink" style={{ x: inkX }}>
          {options.map(([v, l]) => <span key={v}>{l}</span>)}
        </motion.span>
      </motion.span>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Pieces with their own state
// ---------------------------------------------------------------------------------------------------------------

/** The volume, under the master: the track lit amber up to a 28 px thumb, the level in mono. */
function Volume({ value, on }: { value: number; on: boolean }) {
  const id = useId();
  const pct = Math.round(value * 100);
  return (
    <div className={`st-row is-sub st-vol${on ? '' : ' is-off'}`}>
      <span className="st-well is-empty" aria-hidden="true" />
      <label className="st-label" htmlFor={id}>Volume</label>
      <input id={id} type="range" min={0} max={1} step={0.05} value={value} disabled={!on} aria-valuetext={`${pct}%`}
        className="st-range" style={{ '--v': value } as CSSProperties}
        onChange={(e) => { const v = Number(e.target.value); unlockAudio(); patch(soundPatch.volume(v)); setVolume(v); }}
        onPointerUp={() => void vfx('click')} />
      <span className="st-vol-value t-data" aria-hidden="true">{pct}%</span>
    </div>
  );
}

/** Copy, which says so in place: the glyph turns to a check and the word to Copied, then both come back. */
function CopyCode({ code, onFail }: { code: string; onFail: () => void }) {
  const [done, setDone] = useState(false);
  useEffect(() => { if (!done) return; const t = setTimeout(() => setDone(false), 2400); return () => clearTimeout(t); }, [done]);
  return (
    <Button size="sm" icon={done ? 'check' : 'copy'} className="st-copy" aria-live="polite"
      onClick={async () => { try { await navigator.clipboard.writeText(code); setDone(true); } catch { onFail(); } }}>
      {done ? 'Copied' : 'Copy'}
    </Button>
  );
}

/**
 * The recovery code in Martian Mono, in fours, on a five-column grid: the first part on the first line, the dash
 * under its start, the second part as a block beside it. Selecting it takes the whole code, exactly as it is typed.
 */
function Code({ code }: { code: string }) {
  const [a = '', b = ''] = code.split('-');
  const fours = (s: string) => s.match(/.{1,4}/g) ?? [];
  const head = fours(a), tail = fours(b);
  // the usual shape (20 and 32 characters): five groups, then the dash and four, then a gap and four
  const grid = head.length === 5 && tail.length % 4 === 0;
  return (
    <p className={`st-code${grid ? ' is-grid' : ''}`} aria-label={`Recovery code: ${code}`}>
      {head.map((c, i) => <span key={`a${i}`}>{c}</span>)}
      <span className="st-code-dash">-</span>
      {tail.map((c, i) => [grid && i > 0 && i % 4 === 0 ? <span key={`g${i}`} aria-hidden="true" /> : null, <span key={`b${i}`}>{c}</span>])}
    </p>
  );
}

/** Restore from a code: the field, then what was found. Nothing changes until a choice is made in the next step. */
function RestoreForm({ onFound }: { onFound: (s: AppState, code: string, savedAt: string) => void }) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const go = async () => {
    // the code is shown in fours: spaces typed or pasted with it are not part of it
    const clean = code.replace(/\s+/g, '');
    if (!clean || busy) return;
    setBusy(true); setError('');
    try { const b = await fetchBackup(clean); onFound(b.state, clean, b.savedAt); } catch (e) { setError(e instanceof Error ? e.message : 'Could not restore.'); }
    setBusy(false);
  };
  return (
    <>
      <p className="t-body text-concrete">Type the recovery code from your other phone. Nothing changes until you choose what to do with it.</p>
      <input value={code} onChange={(e) => { setCode(e.target.value); setError(''); }} onKeyDown={(e) => { if (e.key === 'Enter') void go(); }}
        placeholder="Recovery code" aria-label="Recovery code" autoCapitalize="off" autoCorrect="off" autoComplete="off" spellCheck={false} enterKeyHint="go"
        className="field st-code-field mt-5" aria-invalid={!!error} aria-describedby={error ? 'st-restore-error' : undefined} />
      {error && <p id="st-restore-error" className="st-error mt-3" role="alert">{error}</p>}
      <Button variant="primary" size="lg" className="mt-6 w-full" disabled={!code.trim() || busy} onClick={() => void go()}>{busy ? 'Looking for it' : 'Restore'}</Button>
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// The page
// ---------------------------------------------------------------------------------------------------------------

export default function Settings() {
  const settings = useStore((s) => s.settings);
  const sessions = useStore((s) => s.sessions.length);
  const weighIns = useStore((s) => s.body.length);
  const live = useStore((s) => !!s.active);
  const online = useOnline();
  const m = soundModel(settings);
  const vibe = vibeOf(settings);
  const later = useAfterCut();

  // ---- data ----
  const [pending, setPending] = useState<AppState | null>(null);
  const [found, setFound] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [importError, setImportError] = useState('');
  const [exported, setExported] = useState(false);
  const [dataNote, setDataNote] = useState('');
  const [info, setInfo] = useState(backupInfo());
  const [backing, setBacking] = useState<'' | 'busy' | 'done' | 'failed'>('');
  const [copyFailed, setCopyFailed] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => onBackupChange(() => setInfo({ ...backupInfo() })), []);
  useEffect(() => { if (!exported) return; const t = setTimeout(() => setExported(false), 2400); return () => clearTimeout(t); }, [exported]);
  useEffect(() => { if (backing !== 'done' && backing !== 'failed') return; const t = setTimeout(() => setBacking(''), 2400); return () => clearTimeout(t); }, [backing]);
  const mine = recoveryCode();

  // ---- the end ----
  const [over, setOver] = useState(false);
  const [erase, setErase] = useState(false);
  const [clearBody, setClearBody] = useState(false);
  const [keepDay, setKeepDay] = useState<'today' | 'keep'>('today');
  const [endNote, setEndNote] = useState('');

  // ---- about ----
  const [installable, setInstallable] = useState(canInstall());
  useEffect(() => { const off = onInstallChange(() => setInstallable(canInstall())); return () => { off(); }; }, []);
  const standalone = isStandalone();
  const quota = useQuota();

  // ---- day 1 ----
  const day1 = settings.startDate || META.startDate;
  // the date is set down in place when it changes here, never when the page arrives
  const arrivedWith = useRef(day1);
  const [pick, setPick] = useState('');
  const setDay1 = (d: string) => setState((s) => ({ ...s, settings: { ...s.settings, startDate: d } }));

  // ---- handlers (the same ones this page always had) ----
  const chooseVibe = (v: Vibe) => {
    patch({ vibe: v });
    // the Cold Open answers at once: the slash, and the lamp dips
    if (v === 'cold') { void vfx('slash', { gain: 0.7 }); ambient.pulse('flicker'); }
  };
  /** Back to Day 1: workouts, the session in progress and habit check-offs go; weigh-ins stay unless asked. */
  const startOver = (d: string) => {
    setState((s) => ({ ...s, sessions: [], active: null, habits: {}, body: clearBody ? [] : s.body, settings: { ...s.settings, startDate: d } }));
    try { localStorage.removeItem('tempo.punched'); } catch { /* ignore */ }
    setOver(false); setClearBody(false);
    setEndNote(`Fresh start. Day 1 is ${fmtLong(d)}.`);
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(getState(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `tempo-backup-${todayISO()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    setExported(true);
  };
  const onFile = async (f?: File) => {
    setImportError('');
    if (!f) return;
    // a file that is not JSON at all says so plainly; parseState's own messages are already readable
    try { setFound(''); setPending(parseState(JSON.parse(await f.text()))); } catch (e) { setImportError(e instanceof SyntaxError ? 'That file is not a backup.' : e instanceof Error ? e.message : 'Could not read that file.'); }
    if (file.current) file.current.value = '';
  };
  const onRestore = (st: AppState, code: string, savedAt: string) => { setFound(savedAt); setPending(st); if (code !== recoveryCode()) adoptCode(code); };
  const closeData = () => { setPending(null); setRestoring(false); };
  const backUp = async () => { setBacking('busy'); const ok = await backupNow(true); setBacking(ok ? 'done' : 'failed'); };

  // ---- what each line says ----
  const backupHelp = backing === 'busy' ? 'Backing up'
    : backing === 'done' ? 'Backed up just now'
    : backing === 'failed' ? 'Could not back up. It retries by itself.'
    : !online ? 'Waits for a connection'
    : info.error ? 'The last try failed. It retries by itself.'
    : info.lastAt ? `Automatic. Last backup ${ago(info.lastAt)}` : 'Automatic. Not backed up yet';
  const backupTone = backing === 'done' ? 'core' : backing === 'failed' || (!backing && online && info.error) ? 'cut' : undefined;
  const wallOn = !(settings.battery === 'on' || settings.dataSaver || settings.clean);
  const engine = hapticEngine();
  const foundAt = found ? new Date(found) : null;

  return (
    <div className="st-page-wrap">
      <PageHeader title="Settings" />
      {/* the shell's column, so every group starts on the title's edge; the groups themselves stay a reading width */}
      <div className="gutter mx-auto max-w-5xl">
      <div className="st-page">

        <Group id="sound" title="Session and sound" foot={<p className="st-foot">On iPhone, haptics need iOS 18 or later.</p>}>
          <div className="st-plate plate">
            <Row icon="vibe" label={<span id="st-vibe">Vibe</span>} wide
              help={vibe === 'cold' ? 'The lamp, the cut, the narrator.' : 'Straight to Today, quieter.'}
              end={<Choice value={vibe} onChange={chooseVibe} labelledBy="st-vibe" options={[['cold', 'Cold Open'], ['classic', 'Classic']] as const} />} />
            <Row icon="replay" label="Replay the Cold Open" onPress={() => { unlockAudio(); replayIntro(); }} />
          </div>
          <div className="st-plate plate">
            <Row icon={m.on ? 'sound-on' : 'sound-off'} label="Sound" on={m.on} onToggle={(v) => { unlockAudio(); patch(soundPatch.master(v)); }} />
            <Volume value={m.volume} on={m.on} />
            <Row icon="narrator" label="Narrator" on={m.channels.narrator > 0} disabled={!m.on}
              onToggle={(v) => { patch(soundPatch.narrator(v)); if (v) narrate('set', { gap: 0 }); }} />
            <Row icon="room-tone" label="Room tone" on={m.channels.room > 0} disabled={!m.on} onToggle={(v) => patch(soundPatch.room(v))} />
            <Row icon="ticks" label="Tempo ticks" on={m.ticks} disabled={!m.on} onToggle={(v) => patch(soundPatch.ticks(v))} />
            <Row icon="timer" label="Rest clicks" on={m.restClicks} disabled={!m.on} onToggle={(v) => patch(soundPatch.restClicks(v))} />
          </div>
          <div className="st-plate plate">
            <Row icon="layers" label="Living wall" help="Off holds the room still." on={wallOn}
              onToggle={(v) => patch(v ? { battery: settings.battery === 'on' ? 'auto' : settings.battery, dataSaver: false, clean: false } : { battery: 'on' })} />
            <Row icon="haptics" label="Haptics" help={engine === 'none' ? 'Nothing to feel on this device' : undefined} on={settings.haptics} onToggle={(v) => patch({ haptics: v })}
              aside={<Button variant="quiet" size="sm" className="st-test" disabled={!settings.haptics || engine === 'none'} onClick={() => haptic('success')}>Test</Button>} />
          </div>
        </Group>

        {/* below the fold: drawn once the cut has landed, behind a block of about the same height */}
        {later ? (<>
          <Group id="program" title="Program">
            <div className="st-plate plate">
              <Row icon="calendar" label="Day 1" wide help="Your weeks start on its weekday. Moving it keeps everything you logged."
                end={<span key={day1} className={`st-value${day1 !== arrivedWith.current ? ' st-swap' : ''}`}>{fmtLong(day1)}</span>}>
                <div className="st-pair">
                  <Button size="sm" disabled={day1 === todayISO()} onClick={() => setDay1(todayISO())}>Day 1 is today</Button>
                  <label className="btn btn-sm btn-secondary st-date" data-press="">
                    Pick a date
                    <input type="date" aria-label="Pick your Day 1" value={pick || day1}
                      onChange={(e) => { const v = e.target.value; if (/^\d{4}-\d{2}-\d{2}$/.test(v)) { setPick(v); setDay1(v); } }} />
                  </label>
                </div>
              </Row>
              {/* only a real figure: the worker answers a bare `fallback` when it is not set up, and that is no number */}
              {mwLive() && quota && Number.isFinite(quota.used) && Number.isFinite(quota.cap) && (
                <Row icon="film" label="Demo videos"
                  help={quota.fallback || quota.used >= quota.cap ? `All ${quota.cap} used. Form cards until the 1st.` : `${quota.used} of ${quota.cap} plays used this month`} />
              )}
            </div>
          </Group>

          <Group id="data" title="Data and backup"
            foot={dataNote ? <p className="st-note" role="status"><Icon name="check" size={16} stamp />{dataNote}</p> : null}>
            <div className="st-plate plate">
              <Row icon="backup" label="Back up now" help={backupHelp} tone={backupTone} disabled={backing === 'busy' || !online} onPress={() => void backUp()} />
              <Row icon="copy" label="Recovery code" wide end={<CopyCode code={mine} onFail={() => setCopyFailed(true)} />}>
                <Code code={mine} />
                <p className="st-help">{copyFailed ? 'Select the code and copy it.' : 'On a new phone it restores everything.'}</p>
              </Row>
              <Row icon="restore" label="Restore from a code" help={online ? undefined : 'Needs a connection'} disabled={!online}
                onPress={() => setRestoring(true)} aria-haspopup="dialog" end={<Icon name="chevron-right" size={16} />} />
              <Row icon="export" label="Export JSON" help={exported ? 'Downloaded' : undefined} tone="core" onPress={exportJson} />
              <Row icon="import" label="Import JSON" help={importError || undefined} tone="cut" onPress={() => file.current?.click()} aria-haspopup="dialog" />
              <input ref={file} type="file" accept="application/json,.json" className="sr-only" tabIndex={-1} aria-hidden="true" onChange={(e) => onFile(e.target.files?.[0])} />
            </div>
          </Group>

          <Group id="about" title="About"
            foot={(
              <ul className="st-credits" aria-label="Credits">
                <li>
                  <span className="text-bone">Exercise data and videos provided by MuscleWiki.com</span>. They stream
                  from <a className="st-link" href="https://musclewiki.com" target="_blank" rel="noreferrer">musclewiki.com</a> and are never stored here.
                </li>
                <li>Type: Bodoni Moda, Instrument Sans and Martian Mono; on the TV, Big Shoulders, Special Elite, VT323 and Mr Dafoe. SIL Open Font License.</li>
                <li>The narrator and the sounds were made for this app with ElevenLabs.</li>
                <li className="st-version">Version <span className="t-data">{version}</span></li>
              </ul>
            )}>
            {!standalone && (
              <div className="st-plate plate">
                {installable
                  ? <Row icon="install" label="Install the app" help="Works offline in the gym." onPress={() => void install()} />
                  : <Row icon="install" label="Install the app" help="Share, then Add to Home Screen." />}
              </div>
            )}
          </Group>

          {/* the end: set apart. These only fill with blood inside their sheets. */}
          <section className="st-zone" aria-label="Start over or erase">
            <div className="st-zone-pair">
              <Button variant="destructive" onClick={() => { setKeepDay('today'); setOver(true); }} aria-haspopup="dialog">Start over</Button>
              <Button variant="destructive" onClick={() => setErase(true)} aria-haspopup="dialog">Erase all data</Button>
            </div>
            {endNote && <p className="st-note" role="status"><Icon name="check" size={16} stamp />{endNote}</p>}
          </section>
        </>) : <div className="st-later" aria-hidden="true" />}
      </div>
      </div>

      {/* restore and import share one sheet: the code (restore only), then what to do with what was found */}
      <Sheet open={restoring || !!pending} onClose={closeData} title={pending ? 'Import backup' : 'Restore'}>
        {pending ? (
          <>
            <p className="t-body text-concrete">
              {foundAt ? <>Saved {day(foundAt)} at {clock(foundAt)}. </> : null}
              {plural(pending.sessions.length, 'session')} and {plural(pending.body.length, 'weigh-in')}.
            </p>
            <div className="st-sheet-actions">
              <Button variant="primary" size="lg" onClick={() => { replaceState(mergeStates(getState(), pending)); closeData(); setDataNote('Merged with this phone.'); }}>Merge with my data</Button>
              <Button onClick={() => { replaceState({ ...pending, settings: getState().settings }); closeData(); setDataNote('Replaced from the backup.'); }}>Replace my data</Button>
            </div>
            <p className="st-sheet-foot">Merge adds what this phone is missing. Replace swaps this phone's log for the backup; your settings stay.</p>
          </>
        ) : <RestoreForm onFound={onRestore} />}
      </Sheet>

      <Sheet open={over} onClose={() => setOver(false)} title="Start over?">
        <dl className="st-terms">
          <div><dt>Removed</dt><dd>{sentence([sessions > 0 && plural(sessions, 'logged session'), live && 'the session in progress', 'your habit check-offs', clearBody && weighIns > 0 && plural(weighIns, 'weigh-in')])}</dd></div>
          <div><dt>Kept</dt><dd>{sentence([!clearBody && weighIns > 0 && plural(weighIns, 'weigh-in'), 'your settings'])}</dd></div>
        </dl>
        <p className="st-sheet-foot">The cloud backup follows within a minute.</p>
        <div className="st-sheet-rows">
          <Row icon="scale" label="Also clear weigh-ins" help={weighIns ? plural(weighIns, 'entry', 'entries') : 'None logged'} on={clearBody} onToggle={setClearBody} disabled={!weighIns} data-haptic="medium" />
          {day1 !== todayISO() && (
            <div className="st-sheet-choice">
              <p className="t-label" id="st-day1-choice">Day 1</p>
              <Choice value={keepDay} onChange={setKeepDay} labelledBy="st-day1-choice"
                options={[['today', 'Today'], ['keep', `Keep ${fmtShort(day1)}`]] as const} />
            </div>
          )}
        </div>
        <Button variant="destructive" confirm size="lg" className="mt-6 w-full" data-haptic="heavy" onClick={() => startOver(keepDay === 'today' ? todayISO() : day1)}>Start over</Button>
      </Sheet>

      <Sheet open={erase} onClose={() => setErase(false)} title="Erase everything?">
        <dl className="st-terms">
          <div><dt>Removed</dt><dd>{sentence([sessions > 0 && plural(sessions, 'logged session'), weighIns > 0 && plural(weighIns, 'weigh-in'), 'your habits', 'your settings'])}</dd></div>
          <div><dt>Kept</dt><dd>Your recovery code.</dd></div>
        </dl>
        <p className="st-sheet-foot">The cloud backup follows within a minute.</p>
        <div className="st-sheet-actions">
          <Button icon={exported ? 'check' : 'export'} onClick={exportJson} aria-live="polite">{exported ? 'Downloaded' : 'Export a copy first'}</Button>
          <Button variant="destructive" confirm size="lg" data-haptic="heavy" onClick={() => { replaceState(emptyState()); setErase(false); setEndNote('Erased. This phone starts fresh.'); }}>Erase</Button>
        </div>
      </Sheet>
    </div>
  );
}
