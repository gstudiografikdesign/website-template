import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useStore, setState } from '../lib/store';
import { live } from '../film/state';
import { WORDMARK_PATH, WORDMARK_VIEW, Wordmark } from './Wordmark';

/** Logo particles on a light 2D canvas: sampled from the wordmark itself, then carried off into the star field. */
function dissolve(canvas: HTMLCanvasElement, logo: DOMRect, done: () => void) {
  const dpr = Math.min(devicePixelRatio, 2), W = innerWidth, H = innerHeight;
  canvas.width = W * dpr; canvas.height = H * dpr;
  const ctx = canvas.getContext('2d')!;
  const s = document.createElement('canvas');
  s.width = Math.round(logo.width * dpr); s.height = Math.round(logo.height * dpr);
  const sx = s.getContext('2d', { willReadFrequently: true })!;
  sx.scale(s.width / WORDMARK_VIEW[2], s.height / WORDMARK_VIEW[3]);
  sx.lineWidth = 7; sx.strokeStyle = '#fff'; sx.stroke(new Path2D(WORDMARK_PATH));
  const px = sx.getImageData(0, 0, s.width, s.height).data;
  const pts: { x: number; y: number; a: number; r: number; d: number; b: number }[] = [];
  const step = Math.max(1, Math.round(dpr * 0.75));
  for (let y = 0; y < s.height; y += step) for (let x = 0; x < s.width; x += step) {
    if (px[(y * s.width + x) * 4 + 3] < 120) continue;
    const wx = logo.left + x / dpr, wy = logo.top + y / dpr;
    pts.push({ x: wx, y: wy, a: Math.atan2(wy - H / 2, (wx - W / 2) * 0.5) + (Math.random() - 0.5) * 1.5, r: 40 + Math.random() ** 2 * Math.max(W, H) * 0.62, d: Math.random() * 0.34 + ((wx - logo.left) / logo.width) * 0.22, b: Math.random() });
  }
  const st = { t: 0 };
  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    for (const p of pts) {
      const k = Math.min(1, Math.max(0, (st.t - p.d) / 0.44)), e = k * k * (3 - 2 * k);
      const a = (1 - k) * (0.6 + 0.4 * p.b);
      if (a <= 0.01) continue;
      const swirl = p.a + e * 0.7, z = 1.25 + e * p.b * 1.5;
      ctx.fillStyle = p.b > 0.8 ? `rgba(216,243,255,${a})` : `rgba(191,195,199,${a})`;
      ctx.fillRect(p.x + Math.cos(swirl) * p.r * e, p.y + Math.sin(swirl) * p.r * e * 0.8, z, z);
    }
  };
  draw(); // the particles must stand in the very frame the logo leaves
  return gsap.to(st, { t: 1, duration: 2.1, ease: 'none', onComplete: done, onUpdate: draw });
}

export function Intro({ reduced }: { reduced: boolean }) {
  const progress = useStore((s) => s.progress), ready = useStore((s) => s.ready), started = useStore((s) => s.started);
  const root = useRef<HTMLDivElement>(null), logo = useRef<HTMLDivElement>(null), canvas = useRef<HTMLCanvasElement>(null), shown = useRef({ v: 0 }), num = useRef<HTMLSpanElement>(null);
  const bar = useRef<HTMLDivElement>(null);

  // The displayed number eases toward the measured value, it never runs ahead of it.
  useEffect(() => {
    const t = gsap.to(shown.current, {
      v: progress, duration: 0.45, ease: 'power2.out', overwrite: true,
      onUpdate: () => {
        const v = shown.current.v;
        if (num.current) num.current.textContent = String(Math.floor(v * 100 + 0.001)).padStart(3, '0');
        logo.current?.style.setProperty('--p', v.toFixed(4)); bar.current?.style.setProperty('--p', v.toFixed(4));
      },
    });
    return () => void t.kill();
  }, [progress]);

  useEffect(() => {
    if (!ready || started) return;
    if (reduced) { live.intro = 1; setState({ started: true }); return; }
    const tl = gsap.timeline({ delay: 0.5 });
    tl.call(() => {
      const r = logo.current!.getBoundingClientRect();
      logo.current!.style.visibility = 'hidden';
      dissolve(canvas.current!, r, () => void 0);
    }, undefined, 0);
    tl.to(root.current!.querySelectorAll('[data-fade]'), { autoAlpha: 0, duration: 0.4 }, 0);
    tl.to(root.current, { backgroundColor: 'rgba(5,5,5,0)', duration: 1.1, ease: 'sine.inOut' }, 0.15);
    tl.to(live, { intro: 1, duration: 2.6, ease: 'none' }, 0.3);
    tl.call(() => setState({ started: true }), undefined, 1.9);
    return () => void tl.kill();
  }, [ready, reduced]); // eslint-disable-line react-hooks/exhaustive-deps

  if (started && reduced) return null;
  return (
    <div className={`intro${started ? ' is-done' : ''}`} ref={root} role="status" aria-label="Loading">
      <div className="intro__logo" ref={logo}><Wordmark /></div>
      <div className="intro__beam" ref={bar} data-fade />
      <p className="intro__num tech" data-fade><span ref={num}>000</span> %</p>
      <canvas ref={canvas} className="intro__particles" />
    </div>
  );
}
