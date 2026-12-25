import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { live, clamp } from '../film/state';
import { setConfigure } from '../lib/scroll';
import { getState, setState, useStore } from '../lib/store';
import { PAINTS, WHEELS } from '../vehicle/vehicle.config';
import { paintBlend, wheelBlend } from '../vehicle/materials';
import { Magnetic } from './Magnetic';

export const ZOOM: [number, number] = [5.4, 10.5];
const PITCH: [number, number] = [0.02, 0.95];

export const pickPaint = (i: number) => { if (i !== getState().paint) { paintBlend.to(PAINTS[i]); setState({ paint: i }); } };
export const pickWheel = (i: number) => { if (i !== getState().wheel) { wheelBlend.to(WHEELS[i]); setState({ wheel: i }); } };
const zoom = (d: number) => { live.tDist = clamp(live.tDist * d, ...ZOOM); };
function setView(view: 'exterior' | 'interior') {
  if (getState().view === view) return;
  setState({ view });
  live.tInYaw = 0; live.tInPitch = -0.08;
  gsap.to(live, { interior: view === 'interior' ? 1 : 0, duration: 1.7, ease: 'power3.inOut' });
}
function reset() {
  setView('exterior');
  // take the short way round
  const turn = Math.round((live.yaw - 0.62) / (Math.PI * 2)) * Math.PI * 2;
  live.tYaw = 0.62 + turn; live.tPitch = 0.12; live.tDist = 7.2;
}

/** Drag to rotate, pinch or wheel to zoom, arrow keys for keyboard users. */
function Surface() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current!;
    const ptr = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const rot = (dx: number, dy: number) => {
      const k = 3.4 / Math.min(innerWidth, 1100);
      if (getState().view === 'interior') { live.tInYaw = clamp(live.tInYaw - dx * k * 0.6, -2.4, 2.4); live.tInPitch = clamp(live.tInPitch + dy * k * 0.6, -0.75, 0.6); }
      else { live.tYaw += dx * k; live.tPitch = clamp(live.tPitch + dy * k * 0.7, ...PITCH); }
    };
    const down = (e: PointerEvent) => { ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); el.setPointerCapture(e.pointerId); pinch = 0; };
    const move = (e: PointerEvent) => {
      const p = ptr.get(e.pointerId); if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
      if (ptr.size === 1) rot(dx, dy);
      else { const [a, b] = [...ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (pinch) zoom(pinch / d); pinch = d; }
    };
    const up = (e: PointerEvent) => { ptr.delete(e.pointerId); pinch = 0; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoom(Math.exp(clamp(e.deltaY, -60, 60) * 0.0022)); };
    const key = (e: KeyboardEvent) => {
      const s = 34;
      if (e.key === 'ArrowLeft') rot(-s, 0); else if (e.key === 'ArrowRight') rot(s, 0); else if (e.key === 'ArrowUp') rot(0, s); else if (e.key === 'ArrowDown') rot(0, -s);
      else if (e.key === '+' || e.key === '=') zoom(0.92); else if (e.key === '-') zoom(1.08); else return;
      e.preventDefault();
    };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('keydown', key);
    el.focus({ preventScroll: true });
    return () => { el.removeEventListener('wheel', wheel); };
  }, []);
  return <div ref={ref} className="surface" tabIndex={0} role="application" aria-label="3D view of AETHER 01. Drag or use the arrow keys to rotate, plus and minus to zoom." />;
}

export function Configurator() {
  const { atEnd, mode, paint, wheel, view, lights, form, menu } = useStore((s) => s);
  const on = mode === 'configure';
  useEffect(() => { live.tLights = lights || !on ? 1 : 0; }, [lights, on]);
  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !getState().form && !getState().menu) setConfigure(false); };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [on]);
  return (
    <div inert={form || menu}>
      <section className={`arrive${atEnd && !on ? ' is-on' : ''}`} inert={!atEnd || on} aria-label="AETHER 01">
        <p className="arrive__name">AETHER 01</p>
        <div className="arrive__cta">
          <Magnetic className="btn btn--solid" onClick={() => setConfigure(true)}>Configure your AETHER</Magnetic>
          <Magnetic className="btn" onClick={() => setState({ form: true })}>Request an invitation</Magnetic>
        </div>
      </section>
      {on && (
        <>
          <Surface />
          <section className="dock" aria-label="Configurator">
            <div className="dock__group" role="radiogroup" aria-label="Exterior finish">
              <p className="dock__label"><span className="tech">Finish</span><span className="dock__value" key={paint}>{PAINTS[paint].name}</span></p>
              <div className="dock__row">{PAINTS.map((p, i) => <button key={p.name} type="button" role="radio" aria-checked={i === paint} aria-label={p.name} className="chip" style={{ '--c': p.color } as React.CSSProperties} onClick={() => pickPaint(i)} />)}</div>
            </div>
            <div className="dock__group" role="radiogroup" aria-label="Wheel finish">
              <p className="dock__label"><span className="tech">Wheels</span><span className="dock__value" key={wheel}>{WHEELS[wheel].name}</span></p>
              <div className="dock__row">{WHEELS.map((p, i) => <button key={p.name} type="button" role="radio" aria-checked={i === wheel} aria-label={p.name} className="chip chip--ring" style={{ '--c': p.color } as React.CSSProperties} onClick={() => pickWheel(i)} />)}</div>
            </div>
            <div className="dock__group dock__tools">
              <button type="button" className="tool" aria-pressed={lights} onClick={() => setState({ lights: !lights })}>Lights</button>
              <button type="button" className="tool" aria-pressed={view === 'interior'} onClick={() => setView(view === 'interior' ? 'exterior' : 'interior')}>{view === 'interior' ? 'Exterior' : 'Interior'}</button>
              <button type="button" className="tool" onClick={reset}>Reset view</button>
              <span className="dock__zoom"><button type="button" className="tool tool--i" aria-label="Zoom out" disabled={view === 'interior'} onClick={() => zoom(1.12)}>−</button><button type="button" className="tool tool--i" aria-label="Zoom in" disabled={view === 'interior'} onClick={() => zoom(0.89)}>+</button></span>
            </div>
            <div className="dock__group dock__end">
              <button type="button" className="btn btn--solid btn--s" onClick={() => setState({ form: true })}>Request an invitation</button>
              <button type="button" className="tool" onClick={() => setConfigure(false)}>Back to film</button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
