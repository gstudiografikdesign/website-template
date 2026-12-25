import { lazy, Suspense, useEffect, useMemo, useRef } from 'react';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { buildTimeline, seek } from './film/timeline';
import { CHAPTERS, chapterAt } from './film/chapters';
import { live } from './film/state';
import { detect, prefersReducedMotion } from './lib/quality';
import { lock, startScroll } from './lib/scroll';
import { setState, useStore } from './lib/store';
import { Chrome, Menu } from './ui/Chrome';
import { Configurator } from './ui/Configurator';
import { Cursor } from './ui/Cursor';
import { Fallback } from './ui/Fallback';
import { FilmCopy } from './ui/Film';
import { Intro } from './ui/Intro';
import { InvitationForm } from './ui/InvitationForm';

const Stage = lazy(() => import('./gl/Stage'));

export function App() {
  const track = useRef<HTMLDivElement>(null);
  const reduced = useMemo(prefersReducedMotion, []);
  const gpu = useMemo(detect, []);
  const unsupported = useStore((s) => s.unsupported) || !gpu.ok;
  const started = useStore((s) => s.started), lost = useStore((s) => s.lost), menu = useStore((s) => s.menu), mode = useStore((s) => s.mode);

  useEffect(() => { setState({ tier: gpu.tier }); }, [gpu]);

  useEffect(() => {
    if (unsupported) return;
    history.scrollRestoration = 'manual';
    document.documentElement.classList.toggle('is-reduced', reduced);
    const tl = buildTimeline(track.current!);
    const stop = startScroll(reduced);
    let off = () => {};
    if (reduced) {
      // Chapters become composed stills. Scrolling switches between them behind a short dim, nothing flies.
      tl.scrollTrigger?.disable(false);
      let cur = -1;
      const on = () => {
        const i = chapterAt(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight) + 0.004);
        if (i === cur) return;
        cur = i; seek(i === 0 ? 0.0001 : Math.min(CHAPTERS[i].hero, 0.9999));
        live.curtain = 1; const t0 = performance.now();
        const lift = () => { live.curtain = Math.max(0, 1 - (performance.now() - t0) / 350); if (live.curtain > 0) requestAnimationFrame(lift); };
        lift();
      };
      addEventListener('scroll', on, { passive: true }); on();
      off = () => removeEventListener('scroll', on);
    }
    const move = (e: PointerEvent) => { if (e.pointerType === 'mouse') { live.px = (e.clientX / innerWidth) * 2 - 1; live.py = (e.clientY / innerHeight) * 2 - 1; } };
    addEventListener('pointermove', move, { passive: true });
    return () => { off(); stop(); removeEventListener('pointermove', move); tl.scrollTrigger?.kill(); tl.kill(); };
  }, [reduced, unsupported]);

  useEffect(() => {
    if (unsupported) { lock(false); return; }
    if (mode === 'film') lock(!started || menu);
    if (started) ScrollTrigger.refresh();
  }, [started, menu, unsupported, mode]);

  if (unsupported) return <><Fallback /><InvitationForm /></>;
  return (
    <>
      <a className="skip" href="#story">Skip to the story text</a>
      <Suspense fallback={null}><Stage reduced={reduced} /></Suspense>
      <div ref={track} className="track" />
      <FilmCopy />
      <Configurator />
      <Menu />
      <Chrome />
      <Intro reduced={reduced} />
      <InvitationForm />
      {lost && <p className="lost" role="status">The graphics context was interrupted. Restoring the scene.</p>}
      <Cursor />
    </>
  );
}
