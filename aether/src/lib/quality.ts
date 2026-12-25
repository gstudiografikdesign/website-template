import type { Tier } from './store';

export interface Quality {
  dpr: number; msaa: number; reflection: number; particles: number; instances: number; terrain: [number, number];
  dof: boolean; motionBlur: number; mist: number; text: number;
}

export const QUALITY: Record<Tier, Quality> = {
  high: { dpr: 2, msaa: 4, reflection: 0.5, particles: 14000, instances: 1000, terrain: [420, 300], dof: true, motionBlur: 12, mist: 1, text: 3072 },
  medium: { dpr: 1.35, msaa: 2, reflection: 0.4, particles: 7000, instances: 520, terrain: [280, 200], dof: true, motionBlur: 8, mist: 0.7, text: 2048 },
  low: { dpr: 1, msaa: 2, reflection: 0.3, particles: 2600, instances: 220, terrain: [180, 130], dof: false, motionBlur: 0, mist: 0.4, text: 2048 },
};

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches || new URLSearchParams(location.search).has('reduced');
export const isTouch = () => matchMedia('(pointer: coarse)').matches;

/** WebGL2 probe plus a first guess at the right tier. Measured frame times correct it later. */
export function detect(): { ok: boolean; tier: Tier } {
  const q = new URLSearchParams(location.search);
  if (q.has('nowebgl')) return { ok: false, tier: 'low' };
  let gl: WebGL2RenderingContext | null = null;
  try { gl = document.createElement('canvas').getContext('webgl2'); } catch { /* blocked by policy */ }
  if (!gl) return { ok: false, tier: 'low' };
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase();
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  const forced = q.get('quality');
  if (forced === 'high' || forced === 'medium' || forced === 'low') return { ok: true, tier: forced };
  // without a GPU the film would crawl, the stills tell the story better (force the film with ?quality=low)
  if (/swiftshader|llvmpipe|software|basic render/.test(name)) return { ok: false, tier: 'low' };
  const small = Math.min(screen.width, screen.height) < 820;
  if (isTouch() && small) return { ok: true, tier: (navigator.hardwareConcurrency ?? 4) >= 6 ? 'medium' : 'low' };
  if (/intel|iris|uhd|mali|adreno [1-5]/.test(name)) return { ok: true, tier: 'medium' };
  return { ok: true, tier: 'high' };
}
