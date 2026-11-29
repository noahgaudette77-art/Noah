// Cue bus for the atmosphere layer. Screens fire cues (no GL import); the layer reacts when it is running.
//  coldopen  lamp strike, cones sweep in, slow camera push
//  dolly     camera moves forward through the room (Today → Workout), the next room arrives as it lands
//  impact    a set is stamped: the lamps take the jolt (sway + flicker), dust shakes loose
//  pr        a new best: lamps flare and swing harder, the cones brighten
//  settle    a gentle push-back (summary, coming out of a session)
export type Cue = 'coldopen' | 'dolly' | 'impact' | 'pr' | 'settle';
const ls = new Set<(c: Cue) => void>();
export const cue = (c: Cue) => ls.forEach((l) => l(c));
export const onCue = (l: (c: Cue) => void) => { ls.add(l); return () => { ls.delete(l); }; };
