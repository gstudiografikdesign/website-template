import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { film, LIFT, type Film } from './state';

gsap.registerPlugin(ScrollTrigger);

type Key = [p: number, value: number, ease?: string];

/** Metres driven in chapter six. Wheel rotation, terrain, mist and platform all derive from it. */
export const TRAVEL = 340;

const TRACKS: Partial<Record<keyof Film, Key[]>> = {
  // ── light and sky ──
  stars: [[0, 1], [0.4, 1], [0.44, 0.35], [0.58, 0.35], [0.7, 0.5], [0.76, 0]],
  dust: [[0, 1], [0.24, 1], [0.3, 0.35], [0.42, 0]],
  env: [[0, 2.5], [0.09, 2.2], [0.12, 1.5], [0.145, 2.7], [0.27, 2.8], [0.34, 2.7], [0.385, 1.7], [0.42, 1.5], [0.46, 0.85], [0.535, 0.7], [0.556, 0.0], [0.572, 0.0], [0.588, 0.24], [0.625, 0.24], [0.665, 0.55], [0.72, 0.8], [0.8, 1], [1, 1]],
  envRot: [[0, 0], [0.25, 0.5], [0.4, 1.1], [0.55, 1.1], [0.6, 0], [0.69, 0.55], [0.76, 0], [1, 0]],
  // 0 to 1 studio into dawn, 1 to 2 dawn into the white hall
  envMix: [[0.7, 0], [0.78, 1], [0.85, 1], [0.905, 2]],
  sun: [[0.715, 0], [0.8, 1], [0.86, 0.9], [0.905, 0]],
  macro: [[0.43, 0], [0.465, 1], [0.53, 1], [0.552, 0]],
  exposure: [[0, 1], [0.546, 1], [0.557, 0], [0.57, 0], [0.585, 1]],
  eclipse: [[0.618, 0], [0.665, 1], [0.86, 1], [0.9, 0]],
  moon: [[0.7, 0], [0.8, 1, 'sine.in']],
  dawn: [[0.705, 0], [0.8, 1]],
  white: [[0.848, 0], [0.905, 1]],
  fog: [[0.6, 0.012], [0.72, 0.0016], [0.8, 0.0011], [0.85, 0.0016], [0.9, 0.02]],

  // ── chapter one: the fragment ──
  fragSpin: [[0, 0], [0.085, 0.9, 'none'], [0.125, 1.35, 'sine.out']],
  fragD: [[0.05, 60], [0.112, 64.62, 'power3.in']],
  // fully open before the camera reaches the surface near 0.111, otherwise the passage reads as a cut
  fragDissolve: [[0.093, 0], [0.113, 1, 'sine.in']],
  fragOn: [[0.129, 1], [0.1295, 0, 'none']],

  // ── chapter two: the vortex ──
  vortex: [[0.1, 0], [0.118, 1]],
  vortexSpin: [[0.1, 0], [0.26, 1, 'sine.out']],
  align: [[0.185, 0], [0.272, 1, 'none']],
  vortexOut: [[0.268, 0], [0.33, 1, 'none']],

  // ── chapter three: assembly ──
  car: [[0.2495, 0], [0.25, 1, 'none']],
  assembly: [[0.25, 0], [0.392, 1, 'none']],
  veil: [[0.25, 7], [0.385, 11], [0.4, 60]],
  tail: [[0.39, 0], [0.4, 0.5], [0.545, 0.5], [0.555, 0], [0.6, 0], [0.625, 1]],

  // ── chapter four: section and energy ──
  cut: [[0.424, 1.3], [0.452, -0.02, 'power1.inOut'], [0.488, -0.02], [0.506, -1.3], [0.5595, -1.3], [0.5605, 1.4, 'none']],
  tubCut: [[0.486, 1.3], [0.505, -1.3], [0.5595, -1.3], [0.5605, 1.4, 'none']],
  pulse: [[0.43, 0], [0.46, 1], [0.545, 1], [0.556, 0]],
  a1: [[0.462, 0], [0.47, 1], [0.488, 1], [0.495, 0]],
  a2: [[0.472, 0], [0.48, 1], [0.49, 1], [0.497, 0]],
  a3: [[0.507, 0], [0.514, 1], [0.526, 1], [0.532, 0]],
  a4: [[0.522, 0], [0.53, 1], [0.54, 1], [0.546, 0]],

  // ── chapter five: awakening ──
  head: [[0.594, 0], [0.63, 1, 'none'], [0.86, 1], [0.9, 0.7]],
  beam: [[0.616, 0], [0.638, 1], [0.72, 0.8], [0.78, 0]],
  ground: [[0.622, 0], [0.668, 1]],
  lift: [[0.638, LIFT], [0.672, 0, 'power2.in']],
  ripple: [[0.671, 0], [0.735, 1, 'sine.out']],
  mist: [[0.6, 0], [0.635, 0.8], [0.7, 0.7], [0.78, 0.55], [0.85, 0.35], [0.89, 0]],

  // ── chapter six: distance is the master, speed follows ──
  dist: [[0.7, 0], [0.735, TRAVEL * 0.12, 'power2.in'], [0.83, TRAVEL * 0.86, 'none'], [0.89, TRAVEL, 'power2.out']],
  speed: [[0.7, 0], [0.738, 1], [0.802, 1], [0.818, 0.12], [0.85, 0.1], [0.888, 0]],
  pitch: [[0.698, 0], [0.716, 1], [0.745, 0.15], [0.825, 0], [0.86, -1], [0.888, 0]],
  wake: [[0.71, 0], [0.745, 1], [0.84, 0.8], [0.885, 0]],
  platform: [[0.835, 0], [0.8351, 1, 'none']],

  // ── lens ──
  aperture: [[0, 0.12], [0.07, 0.2], [0.1, 0.9], [0.13, 0.7], [0.15, 0.22], [0.25, 0.25], [0.38, 0.2], [0.44, 0.35], [0.47, 1], [0.5, 0.9], [0.55, 0.4], [0.58, 0.25], [0.72, 0.3], [0.735, 0.7], [0.76, 0.2], [0.79, 0.25], [0.805, 0], [0.87, 0], [0.9, 0.12], [1, 0.12]],
  distort: [[0, 0.25], [0.1, 0.8], [0.13, 1], [0.24, 0.3], [0.3, 0.1], [0.7, 0.1], [0.74, 0.5], [0.83, 0.25], [0.89, 0]],
  velocity: [[0.085, 0], [0.11, 0.6], [0.14, 1], [0.21, 0.8], [0.25, 0]],
  bloom: [[0, 0.35], [0.45, 0.4], [0.58, 0.55], [0.7, 0.6], [0.8, 0.35], [0.88, 0.12]],
  aberration: [[0, 0.2], [0.1, 0.6], [0.14, 0.5], [0.25, 0.15], [0.7, 0.12], [0.75, 0.3], [0.85, 0.05]],

  // ── typography: masked character reveals ──
  t1i: [[0, 0], [0.04, 1, 'none']], t1o: [[0.07, 0], [0.1, 1, 'none']],
  t2i: [[0.142, 0], [0.17, 1, 'none']], t2o: [[0.2, 0], [0.228, 1, 'none']],
  t3i: [[0.335, 0], [0.372, 1, 'none']], t3o: [[0.408, 0], [0.43, 1, 'none']],
  t4i: [[0.446, 0], [0.466, 1, 'none']], t4o: [[0.484, 0], [0.5, 1, 'none']],
  t5i: [[0.65, 0], [0.672, 1, 'none']], t5o: [[0.698, 0], [0.716, 1, 'none']],
  t6i: [[0.75, 0], [0.8, 1, 'none']], t6o: [[0.846, 0], [0.862, 1, 'none']],
  t7i: [[0.915, 0], [0.955, 1, 'none']],
};

/** Supporting copy lives in the DOM for legibility and accessibility, on the same clock. */
const COPY: [selector: string, from: number, to: number, out: number, end: number][] = [
  ['[data-copy="beginning"]', 0.0, 0.0, 0.07, 0.092],
  ['[data-copy="origin"]', 0.155, 0.172, 0.202, 0.22],
  ['[data-copy="creation"]', 0.27, 0.285, 0.325, 0.338],
];

let master: gsap.core.Timeline | null = null;

export function buildTimeline(trigger: HTMLElement) {
  master?.scrollTrigger?.kill();
  master?.kill();
  const tl = gsap.timeline({
    defaults: { ease: 'sine.inOut' },
    scrollTrigger: { trigger, start: 'top top', end: 'bottom bottom', scrub: true },
  });
  tl.fromTo(film, { p: 0 }, { p: 1, duration: 1, ease: 'none' }, 0);
  for (const [name, keys] of Object.entries(TRACKS) as [keyof Film, Key[]][]) {
    film[name] = keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      const [p0, v0] = keys[i - 1];
      const [p1, v1, ease] = keys[i];
      if (v0 === v1) continue;
      tl.fromTo(film, { [name]: v0 }, { [name]: v1, duration: p1 - p0, ...(ease ? { ease } : {}), immediateRender: false }, p0);
    }
  }
  for (const [sel, a, b, c, d] of COPY) {
    const el = document.querySelector(sel);
    if (!el) continue;
    if (b > a) tl.fromTo(el, { autoAlpha: 0, y: 26 }, { autoAlpha: 1, y: 0, duration: b - a, ease: 'power2.out' }, a);
    tl.fromTo(el, { autoAlpha: 1, y: 0 }, { autoAlpha: 0, y: -22, duration: d - c, ease: 'power2.in', immediateRender: false }, c);
  }
  master = tl;
  return tl;
}

/** Evaluate the film at a fixed position without scrolling (reduced motion). */
export function seek(p: number) {
  master?.progress(p);
}
