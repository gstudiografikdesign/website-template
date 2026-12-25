import Lenis from 'lenis';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { live } from '../film/state';
import { CHAPTERS } from '../film/chapters';
import { getState, setState } from './store';

let lenis: Lenis | null = null;
const max = () => document.documentElement.scrollHeight - innerHeight;

export function startScroll(reduced: boolean) {
  if (!reduced) {
    lenis = new Lenis({ lerp: 0.085, wheelMultiplier: 0.9, touchMultiplier: 1.4, autoRaf: false });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
  }
  return () => { gsap.ticker.remove(tick); lenis?.destroy(); lenis = null; locked = false; };
}
const tick = (t: number) => lenis?.raf(t * 1000);

let locked = false;
export function lock(on: boolean) {
  if (on === locked) return; // starting Lenis again would cancel a running chapter flight
  locked = on;
  if (lenis) { if (on) lenis.stop(); else lenis.start(); }
  document.documentElement.classList.toggle('is-locked', on);
}

export const jumpTo = (p: number) => jump(p * max());
const jump = (y: number) => { if (lenis) lenis.scrollTo(y, { immediate: true, force: true }); else scrollTo(0, y); ScrollTrigger.update(); };

/** Neighbouring chapters are travelled, distant ones are reached through a short blackout. */
export function goTo(index: number, instant = false) {
  const p = CHAPTERS[index].hero, y = p * max(), from = scrollY / max();
  if (getState().mode === 'configure') setConfigure(false);
  setState({ menu: false });
  lock(false);
  if (instant || !lenis) { jump(y); return; }
  if (Math.abs(p - from) < 0.24) { lenis.scrollTo(y, { duration: 1.6 + Math.abs(p - from) * 16, easing: (t) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2), force: true }); return; }
  gsap.timeline()
    .to(live, { curtain: 1, duration: 0.45, ease: 'power2.in' })
    .call(() => jump(y))
    .to(live, { curtain: 0, duration: 0.9, ease: 'power2.out' }, '+=0.08');
}

export function setConfigure(on: boolean) {
  if ((getState().mode === 'configure') === on) return;
  if (on) {
    // start the orbit where the film camera stands
    const c = live.camera;
    live.yaw = live.tYaw = Math.atan2(c[2], c[0] - 340); live.pitch = live.tPitch = 0.12; live.dist = live.tDist = 7.2;
  }
  lock(on);
  setState({ mode: on ? 'configure' : 'film', view: 'exterior' });
  gsap.to(live, { configure: on ? 1 : 0, interior: 0, duration: on ? 1.5 : 1.2, ease: 'power3.inOut' });
}
