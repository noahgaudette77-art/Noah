import { describe, expect, it } from 'vitest';
import { type Stack, placePages, shiftStack } from '../src/motion/stack';

const tour = (path: string[], from: Stack = { on: '/', kept: [], gone: [] }) => path.reduce(shiftStack, from);

describe('the page stack (tabs kept off screen between visits)', () => {
  it('keeps every tab visited, and the tab on screen is never also kept', () => {
    const s = tour(['/week', '/body', '/history', '/settings', '/']);
    expect(s.on).toBe('/');
    expect(s.kept.sort()).toEqual(['/body', '/history', '/settings', '/week']);
    expect(s.gone).toEqual([]);
  });
  it('a page pushed from a tab goes once it is left; the tab under it was kept', () => {
    const s = tour(['/week', '/day/2026-12-15', '/week']);
    expect(s.on).toBe('/week');
    expect(s.kept).toEqual(['/']);
    expect(s.gone).toEqual(['/day/2026-12-15']);
  });
  it('coming back to a page on its way out takes it out of the way out', () => {
    const s = tour(['/week', '/day/2026-12-15', '/week', '/day/2026-12-15']);
    expect(s.on).toBe('/day/2026-12-15');
    expect(s.gone).toEqual([]);
    expect(s.kept.sort()).toEqual(['/', '/week']);
  });
  it('going into the session or the summary takes every other page down at once', () => {
    for (const focus of ['/workout', '/summary/2026-12-10-upperB']) {
      const s = tour(['/week', '/body', '/day/2026-12-15', focus]);
      expect(s).toEqual({ on: focus, kept: [], gone: [] });
    }
  });
  it('the summary, once left, goes like any page that is not a tab', () => {
    const s = tour(['/workout', '/summary/x', '/history']);
    expect(s).toEqual({ on: '/history', kept: [], gone: ['/summary/x'] });
  });
  it('a move to the page already on screen changes nothing', () => {
    const s: Stack = { on: '/week', kept: ['/'], gone: [] };
    expect(shiftStack(s, '/week')).toBe(s);
  });
});

describe('the pages in the document (newest first, tabs built while idle last)', () => {
  const doc = (order: string[]) => [...order].reverse();
  it('a tab built while idle goes after the page on screen, in the order it was built', () => {
    let order = placePages([], ['/'], () => false);
    order = placePages(order, ['/', '/week'], (id) => id === '/week');
    order = placePages(order, ['/', '/week', '/body', '/history'], (id) => id !== '/');
    expect(doc(order)).toEqual(['/', '/week', '/body', '/history']);
  });
  it('a page mounted for a move comes first, and no page already there moves', () => {
    const order = placePages(['/history', '/body', '/week', '/'], ['/history', '/body', '/week', '/', '/day/2026-12-15'], () => false);
    expect(doc(order)).toEqual(['/day/2026-12-15', '/', '/week', '/body', '/history']);
  });
  it('a page that has gone leaves the others where they stood', () => {
    const order = placePages(['/week', '/day/x', '/'], ['/week', '/'], () => false);
    expect(order).toEqual(['/week', '/']);
  });
});
