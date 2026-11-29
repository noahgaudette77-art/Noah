// Page choreography. When a page arrives, its surfaces enter by kind, in reading order, after the title has started
// painting: cards rise from below with weight (bigger cards travel further and slower), paper prints drop and settle
// on their tape. Anything below the fold waits and settles in as you scroll to it. Off under reduced motion; the
// workout screen choreographs itself.
const KINDS = 'main .band70, main .print, main .plate, main .brickwall, main .flyer:not(.flyer *), main [data-settle]';

export function choreograph() {
  if (typeof window === 'undefined' || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const els = [...document.querySelectorAll<HTMLElement>(KINDS)].filter((el) => !el.closest('[data-no-choreo]') && !el.parentElement?.closest('.band70, .print, .plate'));
  let order = 0;
  const run = (el: HTMLElement, delay: number) => {
    const h = el.getBoundingClientRect().height;
    const paper = el.classList.contains('print') || el.classList.contains('flyer');
    const dist = Math.min(44, 18 + h / 18);
    const d = Math.min(640, 380 + h * 0.5);
    el.animate(paper
      ? [{ transform: 'translateY(-18px) rotate(-1.6deg)', opacity: 0 }, { transform: 'translateY(2px) rotate(0.4deg)', opacity: 1, offset: 0.62 }, { transform: 'none', opacity: 1 }]
      : [{ transform: `translateY(${dist}px) scale(0.985)`, opacity: 0 }, { transform: 'none', opacity: 1 }],
    { duration: d, delay, easing: 'cubic-bezier(0.05, 0.7, 0.1, 1)', fill: 'backwards' });
  };
  const io = new IntersectionObserver((es) => {
    for (const e of es) if (e.isIntersecting) { io.unobserve(e.target); (e.target as HTMLElement).style.opacity = ''; run(e.target as HTMLElement, 0); }
  }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });
  for (const el of els) {
    const r = el.getBoundingClientRect();
    if (r.top < innerHeight * 0.96) run(el, 70 + Math.min(order++, 6) * 50);
    else { el.style.opacity = '0'; io.observe(el); }
  }
  return () => { io.disconnect(); els.forEach((el) => { el.style.opacity = ''; }); };
}
