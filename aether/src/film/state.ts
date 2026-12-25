/**
 * One mutable record drives every frame. The GSAP master timeline writes the
 * scroll dependent values, components only read them inside useFrame.
 */
export const film = {
  p: 0,
  // sky and light
  stars: 1, dust: 1, eclipse: 0, moon: 0, dawn: 0, white: 0, fog: 0.0,
  env: 0.7, envMix: 0, envRot: 0, sun: 0, macro: 0, exposure: 1,
  // chapter one and two
  fragD: 60, fragSpin: 0, fragDissolve: 0, fragOn: 1,
  vortex: 0, vortexSpin: 0, align: 0, vortexOut: 0,
  // vehicle
  lift: 0.55, veil: 60, assembly: 0, car: 0, cut: 1.4, tubCut: 1.4, pulse: 0,
  head: 0, beam: 0, tail: 0,
  // ground
  ground: 0, ripple: 0, dist: 0, speed: 0, pitch: 0, mist: 0, wake: 0, platform: 0,
  // lens
  aperture: 0, distort: 0, velocity: 0, bloom: 0.35, aberration: 0.15,
  // typography
  t1i: 0, t1o: 0, t2i: 0, t2o: 0, t3i: 0, t3o: 0, t4i: 0, t4o: 0, t5i: 0, t5o: 0, t6i: 0, t6o: 0, t7i: 0, t7o: 0,
  // engineering annotations
  a1: 0, a2: 0, a3: 0, a4: 0,
};
export type Film = typeof film;

/** Values that belong to time or to the visitor, not to scroll. */
export const live = {
  intro: 0,          // 0 logo, 1 film
  curtain: 0,        // short black used by non adjacent chapter jumps
  configure: 0,      // 0 film camera, 1 orbit camera
  interior: 0,
  yaw: 0.62, pitch: 0.16, dist: 7.2,
  tYaw: 0.62, tPitch: 0.16, tDist: 7.2,
  inYaw: 0, inPitch: -0.08, tInYaw: 0, tInPitch: -0.08,
  lights: 1, tLights: 1,
  px: 0, py: 0,      // pointer, -1 to 1
  camera: [0, 0, 0] as [number, number, number],
  fps: 0,
};

export const LIFT = 0.55;
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Frame rate independent smoothing. */
export const damp = (a: number, b: number, k: number, dt: number) => lerp(a, b, 1 - Math.exp(-k * dt));
