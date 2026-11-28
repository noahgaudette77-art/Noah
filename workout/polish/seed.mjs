// Deterministic seed for the polish harness: two weeks of training, weigh-ins and habits (same as scripts/screenshots.mjs).
export const TODAY = '2026-12-14';
export function seed() {
  const day = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const sets = (w, reps, rir = 2) => reps.map((r) => ({ weight: w, reps: r, rir, done: true }));
  const plan = {
    upperA: [['inclinePress', 35, [12, 12, 12, 12]], ['chestSupportedRow', 35, [12, 12, 11, 11]], ['pullover', 30, [15, 14, 13]], ['inclineFly', 20, [15, 15, 15]], ['lateralRaise', 15, [15, 15, 15]], ['inclineReverseFly', 10, [15, 15, 15]]],
    lowerA: [['bulgarian', 25, [12, 12, 11, 10]], ['singleLegRdl', 30, [12, 12, 12]], ['stepUp', 25, [10, 10, 10]], ['hipThrust', 50, [15, 15, 15]], ['weightedCrunch', 20, [15, 14, 13]]],
    upperB: [['seatedPress', 30, [12, 11, 10, 10]], ['oneArmRow', 45, [12, 12, 12, 12]], ['inclineCurl', 20, [13, 12, 11]], ['overheadExtension', 35, [15, 14, 13]], ['lateralRaise', 15, [18, 17, 16]], ['flatPress', 40, [15, 14, 12]]],
    lowerB: [['rdl', 45, [10, 10, 10, 10]], ['reverseLunge', 30, [10, 10, 10]], ['gobletSquat', 50, [15, 15, 15]], ['reverseCrunch', 0, [15, 15, 15]]],
  };
  const sessions = [];
  const start = '2026-11-30';
  for (let w = 0; w < 2; w++) {
    for (const [k, off] of [['upperA', 0], ['lowerA', 1], ['bike', 2], ['upperB', 3], ['lowerB', 4], ['easy', 5]]) {
      const date = day(start, w * 7 + off);
      const t0 = Date.parse(date + 'T11:05:00Z');
      const exercises = (plan[k] ?? []).map(([id, wgt, reps]) => ({ exerciseId: id, stage: 'load', sets: sets(w === 0 ? Math.max(0, wgt - 5) : wgt, reps) }));
      sessions.push({ id: `${date}-${k}`, date, dayKey: k, startedAt: t0, finishedAt: t0 + (exercises.length ? 64 : 26) * 60000, exercises, cardioDone: k === 'bike' ? ['bikeIntervals'] : k === 'easy' ? ['easyCardio'] : ['inclineWalk'] });
    }
  }
  const body = [];
  for (let i = 0; i <= 14; i++) {
    const noise = [0.6, -0.4, 0.2, 0.9, -0.3, 0.1, -0.6, 0.4, -0.2, 0.5, -0.7, 0.3, 0, -0.4, 0.2][i];
    body.push({ date: day(start, i), weight: +(225 - i * 0.32 + noise).toFixed(1), waist: +(41 - i * 0.03).toFixed(2) });
  }
  const habits = {};
  for (let i = 0; i < 14; i++) habits[day(start, i)] = { kcal: true, protein: i % 3 !== 0, steps: i % 4 !== 1, sleep: i % 2 === 0 };
  habits[TODAY] = { kcal: true, protein: true };
  return { version: 1, sessions, active: null, body, habits, settings: { sound: false, haptics: false, ticks: false, audio: false, coldOpen: '2099-01-01' } };
}
