import { Vector2, Vector3, type IUniform, type Texture } from 'three';

/** Uniforms with one identity across all materials. Updated once per frame in Conductor.tsx. */
export const U = {
  uTime: { value: 0 },
  uRes: { value: new Vector2(1, 1) },
  uSunDir: { value: new Vector3(-1, 0.155, 0).normalize() },
  uEclipse: { value: 0 }, uMoon: { value: 0 }, uDawn: { value: 0 }, uWhite: { value: 0 },
  uFog: { value: 0.01 }, uDist: { value: 0 }, uSpeed: { value: 0 },
  uGround: { value: 0 }, uRipple: { value: 0 }, uLift: { value: 0 }, uHead: { value: 0 }, uBeam: { value: 0 }, uTail: { value: 0 },
  uPlatform: { value: 1e4 },
  uVeil: { value: 60 }, uCut: { value: 2 }, uTubCut: { value: 2 }, uPulse: { value: 0 }, uEnergyT: { value: 0 },
  uEnvA: { value: null } as IUniform<Texture | null>, uEnvB: { value: null } as IUniform<Texture | null>, uEnvMix: { value: 0 },
};
export const skyUniforms = { uSunDir: U.uSunDir, uEclipse: U.uEclipse, uMoon: U.uMoon, uDawn: U.uDawn, uWhite: U.uWhite };

/** Layer 1 is what the floor mirror sees. */
export const MIRROR_LAYER = 1;
