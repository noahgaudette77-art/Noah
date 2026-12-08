import type { BodyEntry, HabitDay, ProteinDay, SessionLog } from '../data/types';

export const STORAGE_KEY = 'tempo.v1';
export const SCHEMA_VERSION = 1;

export interface Settings {
  /** legacy master switch from v2; the Iron Room uses `audio` */
  sound: boolean;
  haptics: boolean;
  /** stopwatch ticks that pace the lowering (needs audio) */
  ticks: boolean;
  /** all sound, off by default */
  audio: boolean;
  /** 0..1 */
  volume: number;
  /** coach voice cues (needs audio) */
  voice: boolean;
  /** split-flap flip on every rest second (needs audio) */
  flips: boolean;
  /** room tone loop (needs audio) */
  ambience: boolean;
  /** Clean mode: no grain, distress, flicker, drift or video grade */
  clean: boolean;
  /** raw MuscleWiki footage without the light vintage grade */
  rawVideo: boolean;
  /** look around the room with the phone's motion sensors */
  gyro: boolean;
  /** still room, no drift or dust: auto = when the device looks power-limited */
  battery: 'auto' | 'on' | 'off';
  /** hero loops only on demand */
  dataSaver: boolean;
  /** last day the cold open played (once per day) */
  coldOpen: string;
  /** the user's own Day 1 (any weekday); empty = the program default */
  startDate?: string;
  /** the executive layer over the Iron Room (bone cards, serif numbers, chrome, cold light); missing = 'full' */
  exec?: ExecLevel;
  /** the vibe over everything: 'cold' = the Cold Open (corporate horror layer), 'classic' = the Iron Room as it was; missing = 'cold' */
  vibe?: Vibe;
  /** Cold Open narrator voice; missing = on */
  narrator?: boolean;
  /** mutes every Cold Open sound (drone, hits, ticks, narrator); missing = sound on */
  vibeMute?: boolean;
  /** last day the full Cold Open played (then a 1.5 s cut for the rest of that day) */
  vibeDay?: string;
}

export type Vibe = 'cold' | 'classic';
export const vibeOf = (s: Settings): Vibe => (s.vibe === 'classic' ? 'classic' : 'cold');

export type ExecLevel = 'off' | 'subtle' | 'full';
export const execLevel = (s: Settings): ExecLevel => (s.exec === 'off' || s.exec === 'subtle' ? s.exec : 'full');

export interface AppState {
  version: number;
  sessions: SessionLog[];
  active: SessionLog | null;
  body: BodyEntry[];
  habits: Record<string, HabitDay>;
  /** protein by day and meal (added 2026-12-08; older backups have none and read as empty) */
  protein: Record<string, ProteinDay>;
  settings: Settings;
}

export const emptyState = (): AppState => ({
  version: SCHEMA_VERSION,
  sessions: [],
  active: null,
  body: [],
  habits: {},
  protein: {},
  settings: { sound: false, haptics: true, ticks: true, audio: false, volume: 0.7, voice: true, flips: true, ambience: true, clean: false, rawVideo: false, gyro: false, battery: 'auto', dataSaver: false, coldOpen: '' },
});

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isISO = (v: unknown) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);

const MEAL_IDS = ['breakfast', 'lunch', 'dinner', 'snacks'] as const;
/** Protein by day: keeps every dated day and every meal that holds a finite gram count of zero or more. */
function readProtein(raw: unknown): Record<string, ProteinDay> {
  if (!isObj(raw)) return {};
  const out: Record<string, ProteinDay> = {};
  for (const [d, v] of Object.entries(raw)) {
    if (!isISO(d) || !isObj(v)) continue;
    const day: ProteinDay = {};
    for (const m of MEAL_IDS) { const g = v[m]; if (typeof g === 'number' && Number.isFinite(g) && g >= 0) day[m] = g; }
    out[d] = day;
  }
  return out;
}

/** Validate and normalise anything that claims to be app data. Throws with a readable message. */
export function parseState(raw: unknown): AppState {
  if (!isObj(raw)) throw new Error('File is not an N/G12 Iron Room backup.');
  const base = emptyState();
  const v = typeof raw.version === 'number' ? raw.version : 0;
  if (v > SCHEMA_VERSION) throw new Error('This backup is from a newer version of the app.');
  const sessions = Array.isArray(raw.sessions) ? raw.sessions : [];
  for (const s of sessions) {
    if (!isObj(s) || !isISO(s.date) || typeof s.dayKey !== 'string' || !Array.isArray(s.exercises)) {
      throw new Error('A logged session in this file is malformed.');
    }
  }
  const body = Array.isArray(raw.body) ? raw.body.filter((b) => isObj(b) && isISO(b.date)) : [];
  return {
    version: SCHEMA_VERSION,
    sessions: sessions as SessionLog[],
    active: isObj(raw.active) ? (raw.active as unknown as SessionLog) : null,
    body: body as BodyEntry[],
    habits: isObj(raw.habits) ? (raw.habits as Record<string, HabitDay>) : {},
    protein: readProtein(raw.protein),
    settings: { ...base.settings, ...(isObj(raw.settings) ? (raw.settings as Partial<Settings>) : {}) },
  };
}

export function load(): AppState {
  try {
    const txt = localStorage.getItem(STORAGE_KEY);
    return txt ? parseState(JSON.parse(txt)) : emptyState();
  } catch {
    return emptyState();
  }
}

export function save(state: AppState) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    /* storage full or blocked: keep running in memory */
  }
}

/** Merge an imported backup into current data: sessions by id, body and habits by date. */
export function mergeStates(cur: AppState, inc: AppState): AppState {
  const sessions = new Map(cur.sessions.map((s) => [s.id, s]));
  inc.sessions.forEach((s) => sessions.set(s.id, s));
  const body = new Map(cur.body.map((b) => [b.date, b]));
  inc.body.forEach((b) => body.set(b.date, { ...body.get(b.date), ...b }));
  return {
    ...cur,
    sessions: [...sessions.values()].sort((a, b) => a.startedAt - b.startedAt),
    body: [...body.values()].sort((a, b) => (a.date < b.date ? -1 : 1)),
    habits: { ...cur.habits, ...inc.habits },
    protein: Object.fromEntries([...new Set([...Object.keys(cur.protein), ...Object.keys(inc.protein)])].map((d) => [d, { ...cur.protein[d], ...inc.protein[d] }])),
  };
}
