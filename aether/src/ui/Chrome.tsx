import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { CHAPTERS } from '../film/chapters';
import { film, live } from '../film/state';
import { goTo } from '../lib/scroll';
import { setState, useStore } from '../lib/store';
import { Magnetic } from './Magnetic';
import { Wordmark } from './Wordmark';

/** Persistent navigation: wordmark, chapter, menu, progress, coordinates, guidance. */
export function Chrome() {
  const ch = useStore((s) => s.chapter), started = useStore((s) => s.started), menu = useStore((s) => s.menu), mode = useStore((s) => s.mode), form = useStore((s) => s.form), end = useStore((s) => s.atEnd);
  const line = useRef<HTMLSpanElement>(null), pos = useRef<HTMLSpanElement>(null), pct = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const f = (v: number) => (v < 0 ? '−' : '+') + Math.abs(v).toFixed(1).padStart(5, '0');
    const t = () => {
      if (line.current) line.current.style.transform = `scaleY(${film.p.toFixed(4)})`;
      if (pos.current) pos.current.textContent = `X ${f(live.camera[0])}   Y ${f(live.camera[1])}   Z ${f(live.camera[2])}`;
      if (pct.current) pct.current.textContent = String(Math.round(film.p * 100)).padStart(3, '0');
      const light = film.white > 0.3 || menu;
      document.documentElement.classList.toggle('on-light', light && !menu);
    };
    gsap.ticker.add(t);
    return () => gsap.ticker.remove(t);
  }, [menu]);
  const c = CHAPTERS[ch];
  return (
    <div className={`chrome${started ? ' is-on' : ''}${mode === 'configure' ? ' is-config' : ''}`} inert={form || !started}>
      <header className="top">
        <button type="button" className="top__logo" onClick={() => goTo(0)} aria-label="AETHER, back to the beginning"><Wordmark /></button>
        <p className="top__chapter tech" aria-live="polite"><span key={c.id} className="swap"><span className="dim">{c.index}</span>{c.name}</span></p>
        <Magnetic className="top__menu tech" aria-expanded={menu} aria-controls="menu" onClick={() => setState({ menu: !menu })}>
          <span>{menu ? 'Close' : 'Menu'}</span><i className={menu ? 'bars is-x' : 'bars'} aria-hidden="true" />
        </Magnetic>
      </header>
      <nav className="rail" aria-label="Chapters">
        <span className="rail__line"><span ref={line} /></span>
        {CHAPTERS.map((k, i) => (
          <button key={k.id} type="button" style={{ top: `${(k.range[0] + (i === 6 ? 0.15 : 0)) * 100}%` }} aria-current={i === ch ? 'step' : undefined} onClick={() => goTo(i)}>
            <span className="tech">{k.name}</span><span className="sr">Chapter {k.index}</span>
          </button>
        ))}
      </nav>
      <p className="corner corner--l tech" aria-hidden="true"><span ref={pos} className="coords" /></p>
      <p className="corner corner--r tech" aria-hidden="true"><span className={`guide${end ? ' is-end' : ''}`}><span>Scroll</span><i /></span><span ref={pct}>000</span></p>
    </div>
  );
}

export function Menu() {
  const open = useStore((s) => s.menu), ch = useStore((s) => s.chapter);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    ref.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setState({ menu: false }); };
    addEventListener('keydown', key);
    return () => { removeEventListener('keydown', key); prev?.focus?.({ preventScroll: true }); };
  }, [open]);
  return (
    <div id="menu" ref={ref} className={`menu${open ? ' is-open' : ''}`} inert={!open} data-lenis-prevent>
      <ol className="menu__list">
        {CHAPTERS.map((c, i) => (
          <li key={c.id} style={{ '--i': i } as React.CSSProperties}>
            <button type="button" onClick={() => goTo(i)} aria-current={i === ch ? 'step' : undefined}><span className="tech">{c.index}</span><span className="menu__name"><span>{c.name}</span></span></button>
          </li>
        ))}
      </ol>
      <div className="menu__foot tech"><button type="button" onClick={() => { setState({ menu: false, form: true }); }}>Request an invitation</button><span>AETHER 01 is a fictional concept vehicle</span></div>
    </div>
  );
}
