// Data fixtures for every screen state. Each returns a full tempo.v1 state (schema version 1) plus the date to view.
const day = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const START = '2026-11-30';
const base = (over = {}) => ({ version: 1, sessions: [], active: null, body: [], habits: {}, settings: { sound: false, haptics: false, ticks: false, audio: false, coldOpen: '2099-12-31' }, ...over });
const PLAN = {
  upperA: [['inclinePress', 35, 4], ['chestSupportedRow', 35, 4], ['pullover', 30, 3], ['inclineFly', 20, 3], ['lateralRaise', 15, 3], ['inclineReverseFly', 10, 3]],
  lowerA: [['bulgarian', 25, 4], ['singleLegRdl', 30, 3], ['stepUp', 25, 3], ['hipThrust', 50, 3], ['weightedCrunch', 20, 3]],
  upperB: [['seatedPress', 30, 4], ['oneArmRow', 45, 4], ['inclineCurl', 20, 3], ['overheadExtension', 35, 3], ['lateralRaise', 15, 3], ['flatPress', 40, 3]],
  lowerB: [['rdl', 45, 4], ['reverseLunge', 30, 3], ['gobletSquat', 50, 3], ['reverseCrunch', 0, 3]],
};
function program(weeks, { heavy = false } = {}) {
  const sessions = [], body = [], habits = {};
  for (let w = 0; w < weeks; w++) {
    for (const [k, off] of [['upperA', 0], ['lowerA', 1], ['bike', 2], ['upperB', 3], ['lowerB', 4], ['easy', 5]]) {
      const date = day(START, w * 7 + off);
      const t0 = Date.parse(date + 'T11:05:00Z');
      const exercises = (PLAN[k] ?? []).map(([id, wgt, n]) => ({ exerciseId: id, stage: 'load', sets: Array.from({ length: n }, () => ({ weight: Math.min(50, wgt + Math.floor(w / 3) * 5), reps: heavy ? 12 : 10, rir: 2, done: true })) }));
      sessions.push({ id: `${date}-${k}`, date, dayKey: k, startedAt: t0, finishedAt: t0 + (exercises.length ? 64 : 26) * 60000, exercises, cardioDone: k === 'bike' ? ['bikeIntervals'] : k === 'easy' ? ['easyCardio'] : ['inclineWalk'] });
    }
  }
  for (let i = 0; i <= weeks * 7; i++) body.push({ date: day(START, i), weight: +(225 - i * 0.07 + Math.sin(i) * 0.6).toFixed(1) });
  for (let i = 0; i < weeks * 7; i++) habits[day(START, i)] = { kcal: true, protein: i % 3 !== 0, steps: i % 4 !== 1, sleep: i % 2 === 0 };
  return { sessions, body, habits };
}
const withDate = (f) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, { ...v, state: () => { const s = v.state(); s.settings.coldOpen = v.date; return s; } }]));
export const FIXTURES = withDate({
  'first-run': { date: '2026-11-28', state: () => base() },
  'empty-started': { date: '2026-12-02', state: () => base() },
  'mid-program': { date: '2026-12-14', state: () => base(program(2)) },
  'twelve-months': { date: '2027-11-22', state: () => base(program(51, { heavy: true })) },
  'active-session': { date: '2026-12-14', state: () => {
    const s = base(program(2));
    const date = '2026-12-14';
    s.active = { id: `${date}-upperA-x`, date, dayKey: 'upperA', startedAt: Date.parse(date + 'T15:00:00Z') - 600000, cursor: 0, cardioDone: [],
      exercises: PLAN.upperA.map(([id, w, n], i) => ({ exerciseId: id, stage: 'load', sets: Array.from({ length: n }, (_, j) => ({ weight: w, reps: 10, rir: 2, done: i === 0 && j < 2 })) })) };
    return s;
  } },
  'extremes': { date: '2026-12-14', state: () => {
    const s = base(program(2));
    s.body.push({ date: '2026-12-14', weight: 9999 });
    s.sessions[0].exercises[0].sets[0].weight = 9999;
    return s;
  } },
});
