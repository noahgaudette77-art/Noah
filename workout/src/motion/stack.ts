// The page stack's policy (App.tsx, RouteStack in route.tsx): which pages stay mounted off screen when the page on
// screen changes. Kept apart from App so it can be tested on its own.

const FULLSCREEN = (p: string) => p === '/workout' || p.startsWith('/summary');
const TAB = (p: string) => p === '/' || p === '/week' || p === '/body' || p === '/history' || p === '/settings';

/**
 * The pages in the stack besides the one on screen (`on`). A tab, once visited, stays mounted when it is left (`kept`):
 * off screen, and skipped by the browser's style and layout (route.css, .route-kept), so going back to it is a swap,
 * not a page built again under the tap. Any other page that is left (a day, an exercise, the summary) goes (`gone`),
 * but only once its cut has passed and the app is idle. Going into a focus screen (the session, the summary) takes
 * every other page down in its swap, as a move into the session always has: nothing behind the session is rendered
 * again while sets are logged, and the tabs are built again when they are next visited.
 */
export type Stack = { on: string; kept: string[]; gone: string[] };
export function shiftStack(s: Stack, to: string): Stack {
  if (to === s.on) return s;
  const out = (l: string[]) => l.filter((p) => p !== to);
  // into a focus screen: every other page goes in the same swap, so none of them is rendered again behind the
  // session (each would re-render as soon as the session starts, and measure itself where it is hidden)
  if (FULLSCREEN(to)) return { on: to, kept: [], gone: [] };
  return TAB(s.on)
    ? { on: to, kept: [...out(s.kept), s.on], gone: out(s.gone) }
    : { on: to, kept: out(s.kept), gone: [...out(s.gone), s.on] };
}

/**
 * The order the pages stand in the document (RouteStack in route.tsx), given the order they stood in last (`was`,
 * oldest first, as ids), the ids wanted now (`ids`), and which of the new ones were built while the app was idle
 * (`idle`). Returned oldest first; the document shows it newest first. No page already there ever moves. A page
 * mounted for a move (on screen, or prepared for its cut) is the newest: it comes first in the document, so a page
 * that looks itself up by a selector finds its own elements before those of a page mounted before it. A tab built
 * while idle is the oldest: it goes last in the document, behind everything already there, in the order it was
 * built, so the page on screen still comes first (the skip link, a reader's first heading, `main h1`).
 */
export function placePages(was: string[], ids: string[], idle: (id: string) => boolean): string[] {
  const want = new Set(ids);
  const fresh = ids.filter((id) => !was.includes(id));
  const behind = fresh.filter(idle);
  return [...behind.reverse(), ...was.filter((id) => want.has(id)), ...fresh.filter((id) => !idle(id))];
}
