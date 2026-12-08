// Core program types. Everything the app knows about the plan is typed here
// and instantiated in program.ts.

/** 'bike' and 'easy' belong to the archived first program; 'walk' and 'restSat' to the active one. */
export type DayKey = 'upperA' | 'lowerA' | 'bike' | 'upperB' | 'lowerB' | 'easy' | 'off' | 'walk' | 'restSat';
export type DayKind = 'strength' | 'conditioning' | 'recovery' | 'rest';
export type HeroArt = 'upper' | 'lower' | 'cardio' | 'recovery' | 'rest';

export interface Tempo {
  /** seconds lowering (eccentric) */
  down: number;
  /** pause at the stretch / bottom */
  bottom: number;
  /** seconds lifting (concentric) */
  up: number;
  /** pause at the top / squeeze */
  top: number;
}

export interface Cue {
  text: string;
  /** neutral-spine and other safety cues are rendered prominently */
  priority?: boolean;
}

export interface Exercise {
  id: string;
  name: string;
  short: string;
  /** primary then secondary muscles */
  muscles: { primary: string[]; secondary: string[] };
  cues: Cue[];
  mistake: string;
  /** used once the 50 lb ceiling has been reached and other levers are used up */
  harderVariation: string;
  /** dumbbell = weight is per hand; single = one dumbbell; bodyweight = no load */
  load: 'pair' | 'single' | 'bodyweight';
  perSide: boolean;
  /** starting suggestion in lb (per hand for pairs) */
  startWeight: number;
  /** camera note shown in the demo caption */
  view: string;
}

export interface ExerciseSlot {
  exerciseId: string;
  sets: number;
  reps: [number, number];
  rest: number;
  tempo: Tempo;
  /** exercises sharing a group letter are performed as a superset */
  superset?: string;
  dropSetOnLast?: boolean;
}

export interface CardioBlock {
  id: string;
  name: string;
  kind: 'incline-walk' | 'bike-intervals' | 'easy';
  minutes: number;
  /** min and max minutes for flexible blocks */
  range?: [number, number];
  details: string[];
  intervals?: { rounds: number; hard: number; easy: number };
  demo: 'treadmill' | 'bike';
}

export interface DayPlan {
  key: DayKey;
  weekday: number; // 0 = Sun ... 6 = Sat
  title: string;
  subtitle: string;
  kind: DayKind;
  art: HeroArt;
  slots: ExerciseSlot[];
  cardio: CardioBlock[];
  sauna?: number;
  notes: string[];
}

export interface Habit {
  id: 'kcal' | 'protein' | 'sleep' | 'fast' | 'read' | 'clean';
  label: string;
  target: string;
  detail: string;
}

export interface ProgramMeta {
  name: string;
  startDate: string; // ISO date of Day 1 (any weekday; Day 1 runs the Monday plan)
  weeks: number;
  maxDumbbell: number;
  increment: number;
  start: { weightLb: number; bodyFat: number; heightIn: number };
  /** where the cut ends: weight, body fat and the waist range at the navel */
  goal: { weightLb: number; bodyFat: number; waistIn: [number, number] };
  /** body-fat projection: month -> percent */
  /** lean mass (lb) is modelled rising with training: weight = lean / (1 - bf) */
  projection: { month: number; bf: number; lean: number }[];
  incline: { gradePct: number; mph: number };
  sessionMinutes: number;
}

// ---------- logged data ----------

export interface SetLog {
  weight: number;
  reps: number;
  rir: number; // reps in reserve
  done: boolean;
  drop?: boolean;
}

export interface ExerciseLog {
  exerciseId: string;
  sets: SetLog[];
  /** progression stage that applied during this session */
  stage: ProgressionStage;
}

export interface SessionLog {
  id: string;
  date: string; // ISO date
  dayKey: DayKey;
  startedAt: number;
  finishedAt?: number;
  exercises: ExerciseLog[];
  cardioDone: string[];
  notes?: string;
  /** index of the block the athlete is on (workout mode) */
  cursor?: number;
}

export type ProgressionStage = 'load' | 'tempo4' | 'pause2' | 'extraSet' | 'variation';

export interface BodyEntry {
  date: string;
  weight?: number;
  waist?: number;
}

// 'steps' was a habit until 2026-11-29; older days may still carry it, and it is ignored
export type HabitDay = Partial<Record<Habit['id'] | 'steps', boolean>>;

/** Protein eaten in a day, in grams, by meal (added 2026-12-08). A meal left empty is simply absent. */
export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snacks';
export const MEALS: { id: Meal; label: string }[] = [
  { id: 'breakfast', label: 'Breakfast' }, { id: 'lunch', label: 'Lunch' }, { id: 'dinner', label: 'Dinner' }, { id: 'snacks', label: 'Snacks' },
];
export type ProteinDay = Partial<Record<Meal, number>>;
export const proteinTotal = (d: ProteinDay | undefined) => MEALS.reduce((n, m) => n + (d?.[m.id] ?? 0), 0);
