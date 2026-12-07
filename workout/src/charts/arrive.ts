// A chart's arrival (DESIGN.md section 6: "Charts draw in"), shared by the line, the bars and the spark.
//
// Once a session per chart id, and only for a chart on screen: decided on stage (a page prepared off screen for its
// cut decides nothing), never under reduced motion. The chart then waits, its frame standing and its data held back
// (`data-arrive="wait"`), until any cut that is running has passed; then its data draws in (`data-arrive="go"`) on a
// still page, and the attribute goes once it has played. The attribute is written on the element, so the chart is
// not rendered again for it. charts.css says what waiting and going look like for each kind of chart.
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { firstReveal, onScreen } from '../motion/Odometer';
import { afterCut, useOnStage } from '../motion/route';
import { reducedMotion } from '../motion/tokens';

/**
 * `ready`: the chart has been drawn (it has a width). `span`: how long its arrival plays, in ms, from the moment it
 * goes. Returns nothing: it writes `data-arrive` on `root`.
 */
export function useArrival(root: RefObject<Element>, id: string, ready: boolean, span: number) {
  const onStage = useOnStage();
  const decided = useRef(false);
  const undo = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (decided.current || !onStage || !ready || !el) return;
    decided.current = true;
    if (!firstReveal(id) || reducedMotion() || !onScreen(el)) return;
    el.setAttribute('data-arrive', 'wait');
    let t = 0;
    const cancel = afterCut(() => {
      el.setAttribute('data-arrive', 'go');
      t = window.setTimeout(() => el.removeAttribute('data-arrive'), span);
    });
    undo.current = () => { cancel(); clearTimeout(t); el.removeAttribute('data-arrive'); };
  }, [onStage, ready, id, span, root]);
  // only leaving the page stops it: a chart that re-renders while it waits keeps its arrival
  useEffect(() => () => undo.current?.(), []);
}
