import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, DepthOfField, EffectComposer, ToneMapping } from '@react-three/postprocessing';
import { BlendFunction, Effect, EffectAttribute, ToneMappingMode, type BloomEffect, type DepthOfFieldEffect } from 'postprocessing';
import { HalfFloatType, Matrix4, Uniform, Vector3 } from 'three';
import { film, live, lerp } from '../film/state';
import { AXIS } from '../film/camera';
import type { Quality } from '../lib/quality';
import { U_focus } from './Conductor';

/**
 * Reconstructs world positions from depth and blurs along the projected motion of the
 * passing world. The vehicle itself travels with the camera and stays sharp.
 */
class MotionBlur extends Effect {
  constructor(samples: number) {
    super('MotionBlur', /* glsl */`
      uniform mat4 uInv, uVP; uniform vec3 uVel; uniform float uCar;
      void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
        if (dot(uVel, uVel) < 1e-7) { outputColor = inputColor; return; }
        vec4 w = uInv * vec4(vec3(uv, depth) * 2. - 1., 1.); w /= w.w;
        vec3 q = abs(w.xyz - vec3(0., .62, 0.)) - vec3(2.45, .585, 1.12);
        float onCar = uCar * step(max(q.x, max(q.y, q.z)), 0.);
        vec4 b = uVP * vec4(w.xyz + uVel, 1.);
        vec2 v = b.w > .01 ? (b.xy / b.w * .5 + .5 - uv) : vec2(0.);
        float l = length(v); v *= min(l, .055) / max(l, 1e-5) * (1. - onCar);
        vec4 acc = vec4(0.); float n = 0.;
        float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))));
        for (int i = 0; i < ${samples}; i++) {
          vec2 s = uv + v * ((float(i) + j) / float(${samples}) - .5);
          // never pull the sharp car into the streaks around it
          float d = texture2D(depthBuffer, s).r; vec4 sw = uInv * vec4(vec3(s, d) * 2. - 1., 1.); sw /= sw.w;
          vec3 sq = abs(sw.xyz - vec3(0., .62, 0.)) - vec3(2.45, .585, 1.12);
          float k = 1. - uCar * step(max(sq.x, max(sq.y, sq.z)), 0.) * (1. - onCar);
          acc += texture2D(inputBuffer, s) * k; n += k;
        }
        outputColor = n > .5 ? acc / n : inputColor;
      }`, {
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH, blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([['uInv', new Uniform(new Matrix4())], ['uVP', new Uniform(new Matrix4())], ['uVel', new Uniform(new Vector3())], ['uCar', new Uniform(0)]]),
    });
  }
}

/** Exposure, lens curvature and fringing in linear light, before tone mapping. */
class Lens extends Effect {
  constructor() {
    super('Lens', /* glsl */`
      uniform float uExposure, uDistort, uFringe, uVig;
      void mainUv(inout vec2 uv){ vec2 c = uv - .5; float r = dot(c, c); uv = .5 + c * (1. - uDistort * .075 * (.5 - r)); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec2 c = uv - .5; float r = dot(c, c);
        vec3 col = inputColor.rgb;
        if (uFringe > .01) { vec2 o = c * r * uFringe * .02; vec3 a = texture2D(inputBuffer, uv + o).rgb, b = texture2D(inputBuffer, uv - o).rgb, m = texture2D(inputBuffer, uv).rgb;
          col.r += a.r - m.r; col.b += b.b - m.b; }
        col *= uExposure * mix(1., smoothstep(.78, .10, r), uVig);
        outputColor = vec4(max(col, 0.), 1.);
      }`, {
      blendFunction: BlendFunction.NORMAL,
      uniforms: new Map<string, Uniform>([['uExposure', new Uniform(1)], ['uDistort', new Uniform(0)], ['uFringe', new Uniform(0)], ['uVig', new Uniform(0.5)]]),
    });
  }
}

/** Fine luminance grain after tone mapping. It also dithers the dark gradients. */
class Grain extends Effect {
  constructor() {
    super('Grain', /* glsl */`
      uniform float uAmt;
      float gh(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
        vec2 p = gl_FragCoord.xy + floor(fract(time * 7.) * 24.) * 17.; float n = gh(p) + gh(p + 91.7) - 1.;
        float l = dot(inputColor.rgb, vec3(.3, .6, .1));
        outputColor = vec4(inputColor.rgb + n * uAmt * mix(.55, .8, smoothstep(0., .4, l)) * mix(1., .35, smoothstep(.5, 1., l)), 1.);
      }`, { blendFunction: BlendFunction.NORMAL, uniforms: new Map([['uAmt', new Uniform(0.015)]]) });
  }
}

export function PostFX({ quality, reduced }: { quality: Quality; reduced: boolean }) {
  const camera = useThree((s) => s.camera);
  const blur = useMemo(() => (quality.motionBlur && !reduced ? new MotionBlur(quality.motionBlur) : null), [quality, reduced]);
  const lens = useMemo(() => new Lens(), []);
  const grain = useMemo(() => new Grain(), []);
  const ref = useMemo(() => ({ bloom: null as BloomEffect | null, dof: null as DepthOfFieldEffect | null }), []);
  useEffect(() => () => { blur?.dispose(); }, [blur]);

  useFrame(() => {
    if (blur) {
      const u = blur.uniforms;
      (u.get('uVP')!.value as Matrix4).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      (u.get('uInv')!.value as Matrix4).copy(u.get('uVP')!.value).invert();
      const v = u.get('uVel')!.value as Vector3;
      if (film.speed > 0) v.set(-film.speed * 0.85, 0, 0); else v.set(AXIS[0], 0, AXIS[2]).multiplyScalar(film.velocity * 0.42);
      u.get('uCar')!.value = film.speed > 0 ? 1 : 0;
    }
    const L = lens.uniforms;
    L.get('uExposure')!.value = film.exposure * (1 - live.curtain) * lerp(0, 1, Math.min(1, live.intro * 2.2));
    L.get('uDistort')!.value = reduced ? 0 : film.distort; L.get('uFringe')!.value = film.aberration;
    L.get('uVig')!.value = 0.62 * (1 - film.white * 0.88);
    if (ref.bloom) ref.bloom.intensity = film.bloom;
    if (ref.dof) {
      const coc = ref.dof.cocMaterial, f = U_focus.value, macro = f < 2.2;
      coc.focusDistance = f; coc.focusRange = macro ? f * 0.95 : Math.max(3.2, f * lerp(2.6, 0.75, film.aperture));
      ref.dof.bokehScale = film.aperture * (macro ? 3.4 : 2.6) * (1 - live.interior);
    }
  });

  return (
    <EffectComposer multisampling={quality.msaa} frameBufferType={HalfFloatType} enableNormalPass={false}>
      {quality.dof && !reduced ? <DepthOfField ref={(e: DepthOfFieldEffect | null) => { ref.dof = e; }} focusDistance={5} focusRange={5} bokehScale={2} resolutionScale={0.5} /> : <></>}
      {blur ? <primitive object={blur} /> : <></>}
      <Bloom ref={(e: BloomEffect | null) => { ref.bloom = e; }} mipmapBlur luminanceThreshold={1.05} luminanceSmoothing={0.35} intensity={0.4} radius={0.72} levels={7} />
      <primitive object={lens} />
      <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
      <primitive object={grain} />
    </EffectComposer>
  );
}
