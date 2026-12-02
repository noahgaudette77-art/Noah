// THE PROGRAM. One typed file: meta, exercise library, weekly schedule, cardio, habits.
// Exercise demo films come from MuscleWiki at runtime: see src/data/musclewiki.ts (our id -> their id).
import { getState } from '../logic/store';
import type { CardioBlock, DayPlan, Exercise, Habit, ProgramMeta, Tempo } from './types';

/** The default Day 1. The user can move it to any date in Settings (it can fall on any weekday). */
export const DEFAULT_START = '2026-11-30';

export const META: ProgramMeta = {
  name: 'N/G12 Iron Room',
  get startDate() { return getState().settings.startDate || DEFAULT_START; },
  weeks: 52,
  maxDumbbell: 50,
  increment: 5,
  // The American Psycho Physique plan (Dec 2, 2026): 220 lb at about 23.5% body fat (estimated 22-25%), 5'11.75".
  start: { weightLb: 220, bodyFat: 23.5, heightIn: 71.75 },
  // Done cutting at about 185 lb and 10-12% body fat, or when the waist is 31-32 in and the abs show in morning light.
  goal: { weightLb: 185, bodyFat: 11, waistIn: [31, 32] },
  // Checkpoints from the plan at about 1.1 lb a week, lean mass easing from 168.3 to about 164.7 lb (water, glycogen,
  // a little muscle): weight = lean / (1 - bf). Early Feb 210, early Apr 200, early Jun 190, July 185.
  projection: [
    { month: 0, bf: 23.5, lean: 168.3 },
    { month: 2, bf: 20, lean: 168 },
    { month: 4, bf: 16.5, lean: 167 },
    { month: 6, bf: 12.5, lean: 166.25 },
    { month: 7.5, bf: 11, lean: 164.65 },
    { month: 12, bf: 11, lean: 164.65 },
  ],
  incline: { gradePct: 15, mph: 3 },
  sessionMinutes: 45,
};

/** 3 s lowering on every lift, 1 s up, no pauses unless progression adds them */
export const BASE_TEMPO: Tempo = { down: 3, bottom: 0, up: 1, top: 0 };
const SQUEEZE: Tempo = { down: 3, bottom: 0, up: 1, top: 1 };

const NEUTRAL_SPINE = { text: 'Neutral spine: ribs down, back flat from tailbone to head. Hinge at the hips, never round the lower back.', priority: true };

export const EXERCISES: Record<string, Exercise> = {
  inclinePress: {
    id: 'inclinePress', name: 'Incline Dumbbell Press', short: 'Incline Press',
    muscles: { primary: ['Upper chest'], secondary: ['Front delts', 'Triceps'] },
    cues: [
      { text: 'Bench at 30 degrees. Shoulder blades pinched and pressed into the pad.' },
      { text: 'Lower for 3 s until the dumbbells are level with your upper chest.' },
      { text: 'Elbows about 45 to 60 degrees from your sides, forearms vertical.' },
      { text: 'Press up and slightly in; stop just short of locking out.' },
    ],
    mistake: 'Flaring the elbows to 90 degrees and bouncing at the bottom, which loads the shoulder joint instead of the chest.',
    harderVariation: 'Incline press with a 3 s pause at the chest and 1.5 reps',
    load: 'pair', perSide: false, startWeight: 35, view: '3/4 view',
  },
  chestSupportedRow: {
    id: 'chestSupportedRow', name: 'Chest-Supported Dumbbell Row', short: 'Chest-Supported Row',
    muscles: { primary: ['Lats', 'Mid back'], secondary: ['Rear delts', 'Biceps'] },
    cues: [
      { text: 'Bench at 40 degrees, chest on the pad, chin just over the top.' },
      { text: 'Start with arms long and shoulder blades spread.' },
      { text: 'Drive elbows back toward your hips, squeeze 1 s.' },
      { text: 'Lower for 3 s to a full stretch; keep your chest glued to the pad.' },
    ],
    mistake: 'Lifting the chest off the pad to heave the weight, which turns it into a back-extension cheat.',
    harderVariation: 'Chest-supported row with a 2 s squeeze and 1.5 reps',
    load: 'pair', perSide: false, startWeight: 35, view: 'Side view',
  },
  pullover: {
    id: 'pullover', name: 'Dumbbell Pullover', short: 'Pullover',
    muscles: { primary: ['Lats', 'Chest'], secondary: ['Serratus', 'Long head triceps'] },
    cues: [
      { text: 'Lie along a flat bench, feet planted. Hold one dumbbell under the top plate with both hands.' },
      { text: 'Keep a soft, fixed bend in the elbows the whole set.' },
      { text: 'Lower behind your head for 3 s until your arms line up with your torso.' },
      { text: 'Ribs stay down: do not let your lower back arch to get more range.' },
    ],
    mistake: 'Bending and straightening the elbows, which turns it into a triceps extension.',
    harderVariation: 'Pullover with a 2 s pause at the stretch, hips slightly lowered',
    load: 'single', perSide: false, startWeight: 30, view: 'Side view',
  },
  inclineFly: {
    id: 'inclineFly', name: 'Incline Dumbbell Fly', short: 'Incline Fly',
    muscles: { primary: ['Upper chest'], secondary: ['Front delts'] },
    cues: [
      { text: 'Bench at 30 degrees, palms facing each other over your chest.' },
      { text: 'Lock a slight bend in the elbows and keep it.' },
      { text: 'Open wide for 3 s until you feel a chest stretch, dumbbells at chest level.' },
      { text: 'Hug a big tree to bring them back together.' },
    ],
    mistake: 'Lowering too deep with straight arms, which strains the front of the shoulder.',
    harderVariation: 'Fly with a 2 s pause in the stretch, then 1.5 reps',
    load: 'pair', perSide: false, startWeight: 20, view: 'Front 3/4 view',
  },
  lateralRaise: {
    id: 'lateralRaise', name: 'Dumbbell Lateral Raise', short: 'Lateral Raise',
    muscles: { primary: ['Side delts'], secondary: ['Upper traps'] },
    cues: [
      { text: 'Stand tall, slight forward lean, soft elbows.' },
      { text: 'Raise out to the sides, leading with the elbows, to shoulder height.' },
      { text: 'Keep the dumbbells level, pinkies not higher than thumbs.' },
      { text: 'Lower for 3 s, do not let them crash into your thighs.' },
    ],
    mistake: 'Shrugging and swinging the torso to get the weight up.',
    harderVariation: 'Lean-away single-arm raise holding the bench upright',
    load: 'pair', perSide: false, startWeight: 15, view: 'Front 3/4 view',
  },
  inclineReverseFly: {
    id: 'inclineReverseFly', name: 'Incline Reverse Fly', short: 'Reverse Fly',
    muscles: { primary: ['Rear delts'], secondary: ['Mid traps', 'Rhomboids'] },
    cues: [
      { text: 'Chest on a 40 degree incline, arms hanging, palms facing in.' },
      { text: 'Slight elbow bend, sweep the arms out wide like wings.' },
      { text: 'Stop at shoulder height; do not shrug.' },
      { text: 'Lower for 3 s with control.' },
    ],
    mistake: 'Turning it into a row by bending the elbows and pulling back.',
    harderVariation: 'Reverse fly with a 2 s hold at the top',
    load: 'pair', perSide: false, startWeight: 10, view: 'Front 3/4 view',
  },
  bulgarian: {
    id: 'bulgarian', name: 'Bulgarian Split Squat', short: 'Bulgarian Split Squat',
    muscles: { primary: ['Quads', 'Glutes'], secondary: ['Adductors', 'Hamstrings'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Rear foot laces-down on the bench, front foot far enough forward that the shin stays near vertical.' },
      { text: 'Lower for 3 s straight down until the front thigh is about parallel.' },
      { text: 'Drive through the whole front foot; the rear leg is only for balance.' },
    ],
    mistake: 'Front foot too close to the bench, so the heel lifts and the knee shoots far past the toes.',
    harderVariation: 'Front-foot-elevated Bulgarian split squat (front foot on a plate)',
    load: 'pair', perSide: true, startWeight: 25, view: 'Side view',
  },
  singleLegRdl: {
    id: 'singleLegRdl', name: 'Single-Leg Dumbbell RDL', short: 'Single-Leg RDL',
    muscles: { primary: ['Hamstrings', 'Glutes'], secondary: ['Lower back', 'Adductors'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Soft bend in the standing knee that does not change.' },
      { text: 'Push the hips back for 3 s; the back leg rises in line with your torso.' },
      { text: 'Keep the hips square to the floor and the dumbbells close to the standing leg.' },
    ],
    mistake: 'Rounding the back and opening the hip to the side to reach lower.',
    harderVariation: 'Deficit single-leg RDL standing on a plate with a 2 s pause',
    load: 'pair', perSide: true, startWeight: 30, view: 'Side view',
  },
  stepUp: {
    id: 'stepUp', name: 'Dumbbell Step-Up', short: 'Step-Up',
    muscles: { primary: ['Quads', 'Glutes'], secondary: ['Calves'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Whole foot on the bench, slight forward lean from the hips.' },
      { text: 'Drive up through the top foot; do not push off the floor foot.' },
      { text: 'Stand tall at the top, then lower for 3 s under control.' },
    ],
    mistake: 'Bouncing off the floor foot so the working leg barely does anything.',
    harderVariation: 'Step-up with a 2 s pause at the bottom and no floor-foot push',
    load: 'pair', perSide: true, startWeight: 25, view: 'Side view',
  },
  hipThrust: {
    id: 'hipThrust', name: 'Dumbbell Hip Thrust', short: 'Hip Thrust',
    muscles: { primary: ['Glutes'], secondary: ['Hamstrings', 'Adductors'] },
    cues: [
      { text: 'Neutral spine: chin tucked, ribs down. The movement comes from the hips, not an arching lower back.', priority: true },
      { text: 'Upper back on the bench edge just below the shoulder blades, dumbbell on the hip crease.' },
      { text: 'Feet so the shins are vertical at the top.' },
      { text: 'Drive up until the torso is parallel to the floor, squeeze 1 s, lower for 3 s.' },
    ],
    mistake: 'Arching the lower back at the top instead of finishing with the glutes.',
    harderVariation: 'Single-leg hip thrust with the dumbbell',
    load: 'single', perSide: false, startWeight: 50, view: 'Side view',
  },
  weightedCrunch: {
    id: 'weightedCrunch', name: 'Floor Crunch with Dumbbell', short: 'Weighted Crunch',
    muscles: { primary: ['Abs'], secondary: ['Obliques'] },
    cues: [
      { text: 'Knees bent, feet flat, dumbbell held on the upper chest.' },
      { text: 'Curl the ribs toward the pelvis; the lower back stays on the floor.' },
      { text: 'Squeeze 1 s at the top, exhale hard.' },
      { text: 'Lower for 3 s, keep a fist of space under the chin.' },
    ],
    mistake: 'Yanking the head forward and sitting all the way up with the hip flexors.',
    harderVariation: 'Crunch with the dumbbell held at arm’s length above the chest',
    load: 'single', perSide: false, startWeight: 20, view: 'Side view',
  },
  seatedPress: {
    id: 'seatedPress', name: 'Seated Dumbbell Shoulder Press', short: 'Seated Press',
    muscles: { primary: ['Front and side delts'], secondary: ['Triceps', 'Upper chest'] },
    cues: [
      { text: 'Bench nearly upright, back and head on the pad, feet wide.' },
      { text: 'Start with dumbbells just above the shoulders, elbows slightly in front of the body.' },
      { text: 'Press up and slightly in; do not clash the dumbbells.' },
      { text: 'Lower for 3 s back to ear level.' },
    ],
    mistake: 'Arching the lower back off the pad to turn it into an incline press.',
    harderVariation: 'Seated press with a 2 s pause at the bottom and 1.5 reps',
    load: 'pair', perSide: false, startWeight: 30, view: 'Front 3/4 view',
  },
  oneArmRow: {
    id: 'oneArmRow', name: 'One-Arm Dumbbell Row', short: 'One-Arm Row',
    muscles: { primary: ['Lats', 'Mid back'], secondary: ['Rear delts', 'Biceps'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Knee and hand on the bench, torso close to parallel with the floor.' },
      { text: 'Pull the elbow toward your back pocket, squeeze 1 s.' },
      { text: 'Lower for 3 s to a full stretch without twisting the torso.' },
    ],
    mistake: 'Rotating the torso open to yank the weight up.',
    harderVariation: 'Seal-style one-arm row with a 2 s squeeze (chest on incline)',
    load: 'single', perSide: true, startWeight: 45, view: 'Side view',
  },
  inclineCurl: {
    id: 'inclineCurl', name: 'Incline Dumbbell Curl', short: 'Incline Curl',
    muscles: { primary: ['Biceps (long head)'], secondary: ['Brachialis', 'Forearms'] },
    cues: [
      { text: 'Bench at about 55 degrees, arms hanging straight down behind your torso.' },
      { text: 'Keep the upper arm still; only the forearm moves.' },
      { text: 'Curl with palms up, squeeze at the top.' },
      { text: 'Lower for 3 s to full arm extension.' },
    ],
    mistake: 'Swinging the elbows forward to finish the rep.',
    harderVariation: 'Incline curl with a 2 s squeeze and 1.5 reps',
    load: 'pair', perSide: false, startWeight: 20, view: 'Side view',
  },
  overheadExtension: {
    id: 'overheadExtension', name: 'Overhead Dumbbell Triceps Extension', short: 'Overhead Extension',
    muscles: { primary: ['Triceps (long head)'], secondary: [] },
    cues: [
      { text: 'Sit tall at the end of the bench, brace, ribs down.' },
      { text: 'Hold one dumbbell overhead in both hands, elbows pointing up and narrow.' },
      { text: 'Lower behind your head for 3 s to a deep stretch.' },
      { text: 'Extend without letting the elbows flare.' },
    ],
    mistake: 'Elbows drifting wide and the lower back arching.',
    harderVariation: 'Overhead extension with a 2 s pause at the stretch',
    load: 'single', perSide: false, startWeight: 35, view: 'Side view',
  },
  flatPress: {
    id: 'flatPress', name: 'Flat Dumbbell Press', short: 'Flat Press',
    muscles: { primary: ['Chest'], secondary: ['Front delts', 'Triceps'] },
    cues: [
      { text: 'Shoulder blades back and down, feet planted.' },
      { text: 'Lower for 3 s until the dumbbells are level with your mid chest.' },
      { text: 'Elbows about 45 to 60 degrees from your sides.' },
      { text: 'Last set: drop about 30 percent and go again to 1 to 2 reps short of failure.' },
    ],
    mistake: 'Letting the shoulders roll forward off the bench at the top.',
    harderVariation: 'Flat press with a 2 s pause and a 1.5-rep drop set',
    load: 'pair', perSide: false, startWeight: 40, view: '3/4 view',
  },
  rdl: {
    id: 'rdl', name: 'Dumbbell Romanian Deadlift', short: 'DB RDL',
    muscles: { primary: ['Hamstrings', 'Glutes'], secondary: ['Lower back', 'Lats (grip and position)'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Soft knees that stay soft. Push the hips straight back.' },
      { text: 'Dumbbells slide down the front of the thighs, staying close.' },
      { text: 'Lower for 3 s to just below the knees or until the hamstrings stop you, then drive the hips forward.' },
    ],
    mistake: 'Squatting the weight down with bent knees, or rounding the back to reach the floor.',
    harderVariation: 'Deficit RDL standing on plates with a 2 s pause below the knee',
    load: 'pair', perSide: false, startWeight: 45, view: 'Side view',
  },
  reverseLunge: {
    id: 'reverseLunge', name: 'Dumbbell Reverse Lunge', short: 'Reverse Lunge',
    muscles: { primary: ['Quads', 'Glutes'], secondary: ['Adductors', 'Hamstrings'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Step back long enough that both knees reach about 90 degrees.' },
      { text: 'Lower for 3 s until the back knee hovers just off the floor.' },
      { text: 'Drive through the front heel to stand, then switch or repeat.' },
    ],
    mistake: 'Short step so the front heel lifts and the knee takes all the load.',
    harderVariation: 'Deficit reverse lunge from a plate',
    load: 'pair', perSide: true, startWeight: 30, view: 'Side view',
  },
  gobletSquat: {
    id: 'gobletSquat', name: 'Goblet Squat', short: 'Goblet Squat',
    muscles: { primary: ['Quads', 'Glutes'], secondary: ['Adductors', 'Upper back'] },
    cues: [
      { text: 'Neutral spine: chest proud, back flat, no tucking under at the bottom.', priority: true },
      { text: 'Hold the dumbbell vertically against your chest, elbows down.' },
      { text: 'Feet shoulder-width, toes slightly out; knees track over the toes.' },
      { text: 'Lower for 3 s to at least thighs parallel, then stand.' },
    ],
    mistake: 'Knees caving in and the heels lifting.',
    harderVariation: 'Goblet squat with a 3 s pause at the bottom (1.5 reps)',
    load: 'single', perSide: false, startWeight: 50, view: '3/4 view',
  },
  reverseCrunch: {
    id: 'reverseCrunch', name: 'Lying Reverse Crunch', short: 'Reverse Crunch',
    muscles: { primary: ['Lower abs'], secondary: ['Hip flexors', 'Obliques'] },
    cues: [
      { text: 'Lie flat, arms on the floor, hips and knees at 90 degrees.' },
      { text: 'Curl the pelvis up off the floor, knees toward the chest.' },
      { text: 'Squeeze 1 s, no swinging.' },
      { text: 'Lower the hips for 3 s until the tailbone just touches.' },
    ],
    mistake: 'Swinging the legs instead of curling the pelvis.',
    harderVariation: 'Reverse crunch on the bench, holding the bench behind your head',
    load: 'bodyweight', perSide: false, startWeight: 0, view: 'Side view',
  },
  // ---- added with the American Psycho Physique plan (Dec 2, 2026). Never remove an exercise: history links by id.
  flatFly: {
    id: 'flatFly', name: 'Flat Dumbbell Fly', short: 'Flat Fly',
    muscles: { primary: ['Chest'], secondary: ['Front delts'] },
    cues: [
      { text: 'Lie flat, dumbbells over the chest, palms facing, a soft bend in the elbows that never changes.' },
      { text: 'Open the arms wide for 3 s into a deep chest stretch; stop before the shoulder complains.' },
      { text: 'Bring the dumbbells back up in an arc, as if hugging a barrel.' },
    ],
    mistake: 'Bending and straightening the elbows, which turns the fly into a press.',
    harderVariation: 'Add a 2 s pause in the stretch',
    load: 'pair', perSide: false, startWeight: 20, view: 'Front view',
  },
  rearDeltRaise: {
    id: 'rearDeltRaise', name: 'Bent-Over Rear-Delt Raise', short: 'Rear-Delt Raise',
    muscles: { primary: ['Rear delts'], secondary: ['Upper back'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Hinge forward until the torso is nearly parallel to the floor, dumbbells hanging under the chest.' },
      { text: 'Thumbs forward; lead with the elbows and raise the arms out to the sides to shoulder height.' },
      { text: 'Lower for 3 s. No swinging; light weight, strict reps.' },
    ],
    mistake: 'Squeezing the shoulder blades together and turning it into a row; keep the work in the back of the shoulders.',
    harderVariation: 'Add a 1 s hold at the top of every rep',
    load: 'pair', perSide: false, startWeight: 10, view: 'Front view',
  },
  ballRollout: {
    id: 'ballRollout', name: 'Stability-Ball Rollout', short: 'Ball Rollout',
    muscles: { primary: ['Abs'], secondary: ['Lats', 'Hip flexors'] },
    cues: [
      { text: 'Kneel in front of the stability ball, forearms on top of it, body straight from knees to head.' },
      { text: 'Ribs down and glutes squeezed. Roll the ball out slowly, letting the body follow in one straight line.' },
      { text: 'Go only as far as the lower back stays flat, then pull the ball back with the abs.' },
    ],
    mistake: 'Letting the hips sag so the lower back arches at the far end of the roll.',
    harderVariation: 'Roll out further, or from the toes instead of the knees',
    load: 'bodyweight', perSide: false, startWeight: 0, view: 'Side view',
  },
  latRow: {
    id: 'latRow', name: 'One-Arm Dumbbell Row to the Hip', short: 'Row to Hip',
    muscles: { primary: ['Lats'], secondary: ['Mid back', 'Rear delts'] },
    cues: [
      NEUTRAL_SPINE,
      { text: 'Free hand on the bench, torso close to parallel, dumbbell hanging straight down.' },
      { text: 'Keep the elbow tucked to your side and sweep it back toward the hip, not up toward the ceiling.' },
      { text: 'Lower for 3 s to a full lat stretch. All reps on one arm, then switch.' },
    ],
    mistake: 'Flaring the elbow out and rowing to the chest, which shifts the work to the upper back.',
    harderVariation: 'Add a 2 s squeeze at the hip',
    load: 'single', perSide: true, startWeight: 40, view: 'Side view',
  },
  pushUp: {
    id: 'pushUp', name: 'Push-Up', short: 'Push-Up',
    muscles: { primary: ['Chest'], secondary: ['Triceps', 'Front delts', 'Abs'] },
    cues: [
      { text: 'Hands just wider than the shoulders, body straight from heels to head, glutes and abs tight.' },
      { text: 'Lower for 3 s until the chest is a fist from the floor, elbows about 45 degrees from the body.' },
      { text: 'Push the floor away. Stop each set 1 to 2 reps short of failure.' },
    ],
    mistake: 'Letting the hips sag or the head drop toward the floor.',
    harderVariation: 'Feet-elevated push-up on the bench',
    load: 'bodyweight', perSide: false, startWeight: 0, view: 'Side view',
  },
  hammerCurl: {
    id: 'hammerCurl', name: 'Dumbbell Hammer Curl', short: 'Hammer Curl',
    muscles: { primary: ['Biceps', 'Brachialis'], secondary: ['Forearms'] },
    cues: [
      { text: 'Stand tall, dumbbells at your sides, palms facing each other.' },
      { text: 'Curl up without moving the elbows forward; thumbs lead.' },
      { text: 'Lower for 3 s to straight arms.' },
    ],
    mistake: 'Swinging the torso to get the weight moving.',
    harderVariation: 'Alternate arms with a 1 s squeeze at the top',
    load: 'pair', perSide: false, startWeight: 25, view: 'Front view',
  },
  lyingExtension: {
    id: 'lyingExtension', name: 'Lying Dumbbell Triceps Extension', short: 'Lying Extension',
    muscles: { primary: ['Triceps'], secondary: [] },
    cues: [
      { text: 'Lie on the bench, dumbbells over the shoulders, palms facing each other.' },
      { text: 'Keep the upper arms still and bend only at the elbows, lowering the dumbbells beside your head for 3 s.' },
      { text: 'Straighten the arms and squeeze the triceps. Switch to the overhead version if your elbows object.' },
    ],
    mistake: 'Letting the elbows flare and drift, which turns it into a press.',
    harderVariation: 'Add a 1 s pause at the bottom',
    load: 'pair', perSide: false, startWeight: 15, view: 'Side view',
  },
  legRaise: {
    id: 'legRaise', name: 'Lying Leg Raise', short: 'Leg Raise',
    muscles: { primary: ['Lower abs'], secondary: ['Hip flexors'] },
    cues: [
      { text: 'Lie on the bench and hold it behind your head, legs straight together.' },
      { text: 'Raise the legs to vertical without swinging.' },
      { text: 'Lower slowly for 3 s, keeping the lower back pressed down.' },
    ],
    mistake: 'Dropping the legs fast and letting the lower back arch off the bench.',
    harderVariation: 'Lift the hips off the bench at the top of each rep',
    load: 'bodyweight', perSide: false, startWeight: 0, view: 'Side view',
  },
};

const INCLINE_WALK: CardioBlock = {
  id: 'inclineWalk', name: 'Incline Walk', kind: 'incline-walk', minutes: 20, demo: 'treadmill',
  details: ['15% incline, 3.0 mph', 'Hands off the rails, tall posture', 'Nasal breathing pace'],
};

export const CARDIO: Record<string, CardioBlock> = {
  inclineWalk: INCLINE_WALK,
  bikeIntervals: {
    id: 'bikeIntervals', name: 'Bike Intervals', kind: 'bike-intervals', minutes: 25, demo: 'bike',
    intervals: { rounds: 10, hard: 30, easy: 90 },
    details: ['3 min easy warm-up', '10 rounds: 30 s hard, 90 s easy', '2 min cool-down'],
  },
  easyCardio: {
    id: 'easyCardio', name: 'Easy Walk or Bike', kind: 'easy', minutes: 50, range: [40, 60], demo: 'treadmill',
    details: ['40 to 60 min, conversational pace', 'Incline walk or easy bike', 'Counts toward daily steps'],
  },
};

const s = (exerciseId: string, sets: number, reps: [number, number], rest: number, extra: Partial<import('./types').ExerciseSlot> = {}) => ({
  exerciseId, sets, reps, rest, tempo: BASE_TEMPO, ...extra,
});

// ARCHIVED: the first program (Nov 30 to Dec 2, 2026), 6 sessions a week. Kept so old sessions keep their names.
export const DAYS_V1: DayPlan[] = [
  {
    key: 'upperA', weekday: 1, title: 'Upper A', subtitle: 'Chest, back, shoulders', kind: 'strength', art: 'upper',
    slots: [
      s('inclinePress', 4, [8, 12], 60),
      s('chestSupportedRow', 4, [10, 12], 60, { tempo: SQUEEZE }),
      s('pullover', 3, [12, 15], 45),
      s('inclineFly', 3, [12, 15], 45),
      s('lateralRaise', 3, [15, 15], 45, { superset: 'A' }),
      s('inclineReverseFly', 3, [15, 15], 45, { superset: 'A' }),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Stop every set 1 to 2 reps short of failure.'],
  },
  {
    key: 'lowerA', weekday: 2, title: 'Lower A', subtitle: 'Single-leg strength, glutes, abs', kind: 'strength', art: 'lower',
    slots: [
      s('bulgarian', 4, [8, 12], 60),
      s('singleLegRdl', 3, [10, 12], 60),
      s('stepUp', 3, [10, 10], 60),
      s('hipThrust', 3, [12, 15], 60, { tempo: SQUEEZE }),
      s('weightedCrunch', 3, [12, 15], 30, { tempo: SQUEEZE }),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Reps are per leg on single-leg moves. Do all reps on one side, then switch.'],
  },
  {
    key: 'bike', weekday: 3, title: 'Conditioning', subtitle: 'Bike intervals and sauna', kind: 'conditioning', art: 'cardio',
    slots: [], cardio: [CARDIO.bikeIntervals], sauna: 20,
    notes: ['Hard = about 8 to 9 out of 10 effort. Easy = genuinely easy.', 'Hydrate well before the sauna.'],
  },
  {
    key: 'upperB', weekday: 4, title: 'Upper B', subtitle: 'Shoulders, back, arms, chest', kind: 'strength', art: 'upper',
    slots: [
      s('seatedPress', 4, [8, 12], 60),
      s('oneArmRow', 4, [8, 12], 60, { tempo: SQUEEZE }),
      s('inclineCurl', 3, [10, 15], 45, { superset: 'B' }),
      s('overheadExtension', 3, [10, 15], 45, { superset: 'B' }),
      s('lateralRaise', 3, [15, 20], 30),
      s('flatPress', 3, [10, 15], 60, { dropSetOnLast: true }),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Reps are per arm on the one-arm row.'],
  },
  {
    key: 'lowerB', weekday: 5, title: 'Lower B', subtitle: 'Hinge, lunge, squat, abs', kind: 'strength', art: 'lower',
    slots: [
      s('rdl', 4, [8, 10], 60),
      s('reverseLunge', 3, [10, 10], 60),
      s('gobletSquat', 3, [15, 15], 60),
      s('reverseCrunch', 3, [15, 15], 30, { tempo: SQUEEZE }),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Reps are per leg on reverse lunges.'],
  },
  {
    key: 'easy', weekday: 6, title: 'Easy Cardio', subtitle: '40 to 60 min walk or bike', kind: 'conditioning', art: 'cardio',
    slots: [], cardio: [CARDIO.easyCardio],
    notes: ['Keep it easy enough to hold a conversation.'],
  },
  {
    key: 'off', weekday: 0, title: 'Rest Day', subtitle: 'Off and sauna', kind: 'rest', art: 'recovery',
    slots: [], cardio: [], sauna: 20,
    notes: ['Walk to hit your steps. Prep food for the week.'],
  },
];

/** THE ACTIVE PROGRAM: the American Psycho Physique plan (from Dec 2, 2026). Four lifts a week, every lift followed
 *  by the 20-minute incline walk; Wednesday, Saturday and Sunday are rest days (incline walk only, optional at the
 *  weekend). Pairs sharing a letter are supersets. Rests are capped at 60 s (the owner's rule). */
export const DAYS: DayPlan[] = [
  {
    key: 'upperA', weekday: 1, title: 'Upper A', subtitle: 'Chest, back, shoulders', kind: 'strength', art: 'upper',
    slots: [
      s('inclinePress', 4, [8, 12], 60, { superset: 'A' }),
      s('oneArmRow', 4, [10, 12], 60, { superset: 'A', tempo: SQUEEZE }),
      s('flatFly', 3, [12, 15], 45, { superset: 'B' }),
      s('rearDeltRaise', 3, [12, 20], 45, { superset: 'B' }),
      s('seatedPress', 3, [8, 12], 60, { superset: 'C' }),
      s('lateralRaise', 3, [12, 20], 45, { superset: 'C' }),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Pairs marked A1/A2 are supersets: one set of each back to back, then rest.'],
  },
  {
    key: 'lowerA', weekday: 2, title: 'Lower A', subtitle: 'Quads, hamstrings, abs', kind: 'strength', art: 'lower',
    slots: [
      s('bulgarian', 3, [8, 12], 60),
      s('rdl', 3, [10, 12], 60),
      s('stepUp', 3, [10, 10], 60),
      s('ballRollout', 3, [10, 15], 30),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Reps are per leg on the split squat and step-up.'],
  },
  {
    key: 'walk', weekday: 3, title: 'Rest Day', subtitle: 'Incline walk only', kind: 'rest', art: 'recovery',
    slots: [], cardio: [INCLINE_WALK],
    notes: ['No lifting. The incline walk is the only work today.'],
  },
  {
    key: 'upperB', weekday: 4, title: 'Upper B', subtitle: 'Back, shoulders, arms, chest', kind: 'strength', art: 'upper',
    slots: [
      s('pullover', 4, [10, 15], 45, { superset: 'A' }),
      s('flatPress', 4, [10, 12], 60, { superset: 'A' }),
      s('chestSupportedRow', 4, [10, 12], 60, { superset: 'B', tempo: SQUEEZE }),
      s('lateralRaise', 4, [15, 20], 45, { superset: 'B' }),
      s('inclineCurl', 3, [10, 12], 45, { superset: 'C' }),
      s('overheadExtension', 3, [10, 12], 45, { superset: 'C' }),
      s('latRow', 3, [12, 15], 45),
    ],
    cardio: [INCLINE_WALK],
    notes: ['The row to the hip is last: skip it if you are short on time.'],
  },
  {
    key: 'lowerB', weekday: 5, title: 'Lower B', subtitle: 'Glutes, legs, side delts, arms', kind: 'strength', art: 'lower',
    slots: [
      s('gobletSquat', 3, [12, 15], 60),
      s('singleLegRdl', 3, [10, 10], 60),
      s('hipThrust', 3, [12, 15], 60, { tempo: SQUEEZE }),
      s('pushUp', 2, [8, 20], 45, { superset: 'A' }),
      s('lateralRaise', 3, [15, 20], 45, { superset: 'A' }),
      s('hammerCurl', 3, [10, 12], 45, { superset: 'B' }),
      s('lyingExtension', 3, [10, 12], 45, { superset: 'B' }),
      s('legRaise', 3, [10, 15], 30),
    ],
    cardio: [INCLINE_WALK],
    notes: ['Push-ups: stop each set 1 to 2 reps short of failure.'],
  },
  {
    key: 'restSat', weekday: 6, title: 'Rest Day', subtitle: 'Incline walk, optional', kind: 'rest', art: 'recovery',
    slots: [], cardio: [INCLINE_WALK],
    notes: ['Rest. Walk if you want to.'],
  },
  {
    key: 'off', weekday: 0, title: 'Rest Day', subtitle: 'Incline walk, optional', kind: 'rest', art: 'recovery',
    slots: [], cardio: [INCLINE_WALK],
    notes: ['Rest. Walk if you want to. Prep food for the week.'],
  },
];

/** Archived programs, newest first. Old logged sessions resolve their day through these. */
export const ARCHIVED_PROGRAMS: { id: string; name: string; until: string; days: DayPlan[] }[] = [
  { id: 'iron-room-v1', name: 'Iron Room, 6 sessions a week', until: '2026-12-02', days: DAYS_V1 },
];

/** The plan's daily calorie target by body weight: it steps down as you get lighter (maintenance falls). */
export const CALORIE_STEPS: [number, number][] = [[220, 2400], [210, 2300], [200, 2250], [190, 2200], [185, 2150]];
export const calorieTarget = (weight: number) =>
  CALORIE_STEPS.reduce((best, s) => (Math.abs(s[0] - weight) < Math.abs(best[0] - weight) ? s : best))[1];
/** Daily macros from the plan: 195 g protein, 70 g fat, the rest carbs. */
export const MACROS = { protein: 195, fat: 70 };

export const HABITS: Habit[] = [
  { id: 'kcal', label: 'Calories', target: '2,400 kcal', detail: '195 g protein, 70 g fat, the rest carbs' },
  { id: 'protein', label: 'Protein', target: '195 g', detail: 'Four meals of 40 to 50 g, food first' },
  { id: 'sleep', label: 'Sleep', target: '7 to 9 hours', detail: 'Short sleep on a cut costs muscle' },
  { id: 'fast', label: 'Fasting', target: '14 to 16 hours', detail: 'Last meal by 8 p.m., first meal 10 a.m. to noon' },
  { id: 'read', label: 'Reading', target: '20 min', detail: 'A book, not a screen' },
  { id: 'clean', label: 'No junk', target: 'Zero treats', detail: 'No muffins, chocolate or snacks you have to go buy' },
];

/** The plan a logged or in-progress session was built from: the active day if its exercises match what was logged,
 *  else the archived day with the same key whose exercises do, so a session started under an old program still
 *  opens, totals and summarises against its own exercises. */
export function dayForSession(s: { dayKey: string; exercises: { exerciseId: string }[] }): DayPlan {
  const logged = new Set(s.exercises.map((e) => e.exerciseId));
  const fits = (d: DayPlan) => d.slots.every((x) => logged.has(x.exerciseId));
  const candidates = [...DAYS, ...ARCHIVED_PROGRAMS.flatMap((p) => p.days)].filter((d) => d.key === s.dayKey);
  return candidates.find(fits) ?? dayByKey(s.dayKey);
}

/** A day by key: the active program first, then the archive, so sessions from an old program keep their name. */
export const dayByKey = (key: string) => DAYS.find((d) => d.key === key) ?? ARCHIVED_PROGRAMS.flatMap((p) => p.days).find((d) => d.key === key) ?? DAYS.find((d) => d.key === 'off')!;
export const dayForWeekday = (weekday: number) => DAYS.find((d) => d.weekday === weekday)!;
