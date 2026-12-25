import { Color, DoubleSide, FrontSide, MeshPhysicalMaterial, ShaderChunk, Vector2, Vector3, type IUniform, type MeshPhysicalMaterialParameters, type Texture } from 'three';
import noise from '../gl/glsl/noise.glsl?raw';
import { U } from '../gl/shared';
import { PAINTS, WHEELS, type Finish, type MaterialId } from './vehicle.config';

export type Cut = 'skin' | 'tub' | 'none';

/** Two environments are blended inside the IBL lookup, so light can travel between chapters without a cut. */
const ENV_CHUNK = `
uniform samplerCube uEnvA, uEnvB; uniform float uEnvMix;
vec4 aeEnv(vec3 d, float l){
  vec4 a = textureLod(uEnvA, d, l);
  if (uEnvMix > .002) a = mix(a, textureLod(uEnvB, d, l), uEnvMix);
  return a;
}
${ShaderChunk.envmap_physical_pars_fragment.replaceAll('textureLod( envMap,', 'aeEnv(')}`;

const AO_CHUNK = `
float ambientOcclusion = vAO;
reflectedLight.indirectDiffuse *= ambientOcclusion;
reflectedLight.directDiffuse *= mix(1., ambientOcclusion, .6);
#ifdef USE_CLEARCOAT
  clearcoatSpecularIndirect *= mix(.25, 1., ambientOcclusion);
#endif
float dotNV = saturate(dot(geometryNormal, geometryViewDir));
reflectedLight.indirectSpecular *= mix(.12, 1., computeSpecularOcclusion(dotNV, ambientOcclusion, material.roughness));`;

/** A finish change travels over the body from nose to tail. */
export class FinishBlend {
  readonly u: Record<string, IUniform>;
  private t = 1;
  constructor(f: Finish) {
    const p = () => new Vector3(f.metalness, f.roughness, f.flake);
    this.u = { fA: { value: new Color(f.color) }, fAp: { value: p() }, fB: { value: new Color(f.color) }, fBp: { value: p() }, fT: { value: 1 } };
  }
  to(f: Finish) {
    const { u } = this;
    if (this.t > 0.5) { u.fA.value.copy(u.fB.value); u.fAp.value.copy(u.fBp.value); }
    u.fB.value.set(f.color); u.fBp.value.set(f.metalness, f.roughness, f.flake);
    this.t = 0;
  }
  tick(dt: number) {
    this.t = Math.min(1, this.t + dt / 1.5);
    const t = this.t;
    this.u.fT.value = t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
  }
}
export const paintBlend = new FinishBlend(PAINTS[0]);
export const wheelBlend = new FinishBlend(WHEELS[0]);

interface Opts { cut: Cut; finish?: FinishBlend; emit?: string; glass?: boolean; surface?: string; key: string }

function patch(mat: MeshPhysicalMaterial, o: Opts) {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, o.finish?.u);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aAO; varying float vAO; varying vec3 vCar; varying vec2 vU; uniform float uLift;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 aeW = vec4(transformed, 1.);
        #ifdef USE_INSTANCING
          aeW = instanceMatrix * aeW;
        #endif
        aeW = modelMatrix * aeW; vCar = aeW.xyz - vec3(0., uLift, 0.); vAO = aAO.r; vU = uv;`);
    const cutU = o.cut === 'tub' ? 'uTubCut' : 'uCut';
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying float vAO; varying vec3 vCar; varying vec2 vU;
        uniform float uTime, uVeil, uCut, uTubCut, uPulse, uEnergyT, uHead, uTail;
        ${o.finish ? 'uniform vec3 fA, fAp, fB, fBp; uniform float fT; float fM; vec3 fP;' : ''}
        ${noise}`)
      .replace('#include <envmap_physical_pars_fragment>', ENV_CHUNK)
      .replace('#include <clipping_planes_fragment>', o.cut === 'none' ? '' : `float cutD = ${cutU} - vCar.z; if (cutD < 0.) discard;`)
      .replace('#include <color_fragment>', o.finish ? `
        fM = smoothstep(-.35, .35, vCar.x - (2.9 - fT * 5.8));
        fP = mix(fAp, fBp, fM); diffuseColor.rgb = mix(fA, fB, fM);` : '#include <color_fragment>')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${o.finish ? 'roughnessFactor = fP.y;' : ''}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${o.finish ? 'metalnessFactor = fP.x;' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${o.finish ? `{ // metallic flake, faded before it can alias
          vec3 g = vCar * 1400.; float w = max(length(fwidth(g)), 1e-4);
          normal = normalize(normal + (hash33(floor(g)) - .5) * .16 * fP.z * smoothstep(1.4, .3, w)); }` : ''}
        ${o.surface ?? ''}`)
      .replace('#include <emissivemap_fragment>', `
        ${o.emit ?? ''}
        ${o.cut === 'none' ? '' : `if (${cutU} < 1.25 && ${cutU} > -1.25) totalEmissiveRadiance += vec3(.42, .74, 1.) * (exp(-cutD * 260.) * 1.6 + exp(-cutD * 34.) * .05);`}`)
      .replace('#include <aomap_fragment>', AO_CHUNK)
      .replace('#include <opaque_fragment>', `
        ${o.glass ? `// reflections stay solid while the tint stays transparent
        vec3 gs = totalSpecular; float ga = max(gs.r, max(gs.g, gs.b));
        #ifdef USE_CLEARCOAT
          gs = clearcoatSpecularDirect + clearcoatSpecularIndirect; ga = max(ga, max(gs.r, max(gs.g, gs.b)));
        #endif
        float aeA = clamp(diffuseColor.a + ga * .9, 0., 1.);
        outgoingLight = outgoingLight / max(aeA, .001) * mix(1., aeA, step(aeA, .001)); diffuseColor.a = aeA;` : ''}
        #include <opaque_fragment>
        gl_FragColor.rgb *= 1. - smoothstep(uVeil * .45, uVeil, length(vCar - vec3(0., .5, 0.)));`);
  };
  mat.customProgramCacheKey = () => `ae-${o.key}-${o.cut}`;
  return mat;
}

const LED = `
  float seg = vU.x * 26., cell = fract(seg), id = floor(seg);
  float bars = smoothstep(.0, .10, cell) * smoothstep(1., .90, cell);`;

/** Cached factory: one material per id and section behaviour. */
export function createMaterials(tex: { carbon: Texture; brushed: Texture }) {
  const cache = new Map<string, MeshPhysicalMaterial>();
  const carbonMap = tex.carbon.clone();
  carbonMap.repeat.set(11, 11); carbonMap.needsUpdate = true;

  const spec: Record<MaterialId, () => [MeshPhysicalMaterialParameters, Partial<Opts>?]> = {
    paint: () => [{ clearcoat: 1, clearcoatRoughness: 0.035 }, { finish: paintBlend }],
    rim: () => [{}, { finish: wheelBlend }],
    carbon: () => [{ color: '#0b0c0e', roughness: 0.38, metalness: 0.25, normalMap: carbonMap, normalScale: new Vector2(0.55, 0.55), clearcoat: 0.9, clearcoatRoughness: 0.08 }],
    glass: () => [{ color: '#030506', roughness: 0.02, metalness: 0, ior: 1.52, transparent: true, opacity: 0.62, specularIntensity: 1, clearcoat: 1, clearcoatRoughness: 0, depthWrite: false }, { glass: true }],
    glassDark: () => [{ color: '#020203', roughness: 0.04, metalness: 0.2, clearcoat: 1 }],
    black: () => [{ color: '#08090a', roughness: 0.55, metalness: 0.2 }],
    mesh: () => [{ color: '#060708', roughness: 0.5, metalness: 0.6 }, {
      surface: `{ vec2 g = vec2(vCar.z * 46., vCar.y * 80.); g.x += mod(floor(g.y), 2.) * .5; vec2 q = abs(fract(g) - .5);
        float hole = smoothstep(.40, .30, max(q.x, q.y)); diffuseColor.rgb *= 1. - hole * .9; normal = normalize(normal + vec3(sign(fract(g) - .5) * smoothstep(.28, .40, q) * .5, 0.)); }`,
    }],
    rubber: () => [{ color: '#0c0c0d', roughness: 0.82, metalness: 0 }],
    rimDark: () => [{ color: '#17181a', roughness: 0.42, metalness: 0.9 }],
    alu: () => [{ color: '#a3a7ab', roughness: 0.34, metalness: 1 }],
    titanium: () => [{ color: '#8d8a85', roughness: 0.3, metalness: 1 }],
    steel: () => [{ color: '#8b8f94', roughness: 0.24, metalness: 1 }],
    lam: () => [{ color: '#4c4f53', roughness: 0.4, metalness: 1 }],
    copper: () => [{ color: '#c4683a', roughness: 0.26, metalness: 1 }, {
      emit: `{ float a = atan(vCar.y - .385, vCar.x + 1.02); float w = pow(.5 + .5 * sin(a * 3. - uEnergyT * 6.2832), 14.);
        totalEmissiveRadiance += vec3(.45, .78, 1.) * w * uPulse * .30; }`,
    }],
    energy: () => [{ color: '#0c0f12', roughness: 0.42, metalness: 0.1, clearcoat: 0.6, clearcoatRoughness: 0.25 }, {
      emit: `{ float f = fract(vU.x * 1.15 - uEnergyT); float w = exp(-f * 11.) + exp(-(1. - f) * 60.);
        totalEmissiveRadiance += vec3(.46, .78, 1.) * (w * 2.6 + .035) * uPulse; }`,
    }],
    cooling: () => [{ color: '#7d95a6', roughness: 0.3, metalness: 1 }, {
      emit: `totalEmissiveRadiance += vec3(.25, .55, .85) * .05 * uPulse * (.6 + .4 * sin(vCar.x * 14. - uEnergyT * 12.));`,
    }],
    cell: () => [{ color: '#8f959b', roughness: 0.3, metalness: 1 }, {
      emit: `{ float w = exp(-pow((vCar.x - (-1.1 + fract(uEnergyT * .5) * 2.6)) * 3.2, 2.)); totalEmissiveRadiance += vec3(.4, .72, 1.) * w * .16 * uPulse * smoothstep(.236, .243, vCar.y); }`,
    }],
    leather: () => [{ color: '#121316', roughness: 0.62, metalness: 0 }, {
      surface: `{ vec3 g = vCar * 420.; float w = length(fwidth(g)); normal = normalize(normal + (vec3(vnoise3(g), vnoise3(g + 7.), vnoise3(g + 13.)) - .5) * .35 * smoothstep(1.6, .4, w)); }`,
    }],
    trim: () => [{ color: '#0b0c0d', roughness: 0.85, metalness: 0 }],
    screen: () => [{ color: '#020304', roughness: 0.12, metalness: 0 }, {
      emit: `{ vec2 q = vU; float l = smoothstep(.012, .0, abs(q.y - .34)) * smoothstep(0., .1, q.x) * smoothstep(1., .9, q.x);
        float road = 0.; for (int i = 0; i < 5; i++) { float fi = float(i) - 2.; road += smoothstep(.006, 0., abs(q.x - .5 - fi * (.34 - q.y) * .55 - fi * .05)) * step(q.y, .34); }
        float bar = step(.62, q.y) * step(q.y, .68) * step(.1, q.x) * step(q.x, .1 + .8 * .82) * step(.35, fract(q.x * 40.));
        totalEmissiveRadiance += vec3(.72, .88, 1.) * (l * .8 + road * .35 + bar * .8) * .9 * uHead; }`,
    }],
    brake: () => [{ color: '#2c2d2f', roughness: 0.42, metalness: 0.7 }],
    caliper: () => [{ color: '#1a1c1f', roughness: 0.3, metalness: 0.8, clearcoat: 1, clearcoatRoughness: 0.1 }],
    lightHead: () => [{ color: '#c9d2da', roughness: 0.25, metalness: 0 }, {
      // segments run from the outer end to the centre, then settle to full output
      emit: `{ ${LED} float k = (25. - id) / 26.; float on = smoothstep(k * .62, k * .62 + .06, uHead); float lead = smoothstep(.12, 0., abs(uHead / .62 - k)) * step(uHead, .66);
        float full = smoothstep(.74, .92, uHead); totalEmissiveRadiance += vec3(.86, .94, 1.) * mix(.18, 1., bars) * (on * mix(1.7, 7.5, full) + lead * 6.); }`,
    }],
    lightLens: () => [{ color: '#1b2126', roughness: 0.05, metalness: 0.4, clearcoat: 1 }, {
      emit: `totalEmissiveRadiance += vec3(.84, .93, 1.) * smoothstep(.66, .9, uHead) * 5.;`,
    }],
    lightTail: () => [{ color: '#2a0506', roughness: 0.3, metalness: 0 }, {
      emit: `{ ${LED} float on = smoothstep(vU.x * .8, vU.x * .8 + .15, uTail); totalEmissiveRadiance += vec3(1., .035, .03) * mix(.35, 1., bars) * on * 3.4; }`,
    }],
    lightAmbient: () => [{ color: '#111417', roughness: 0.4 }, { emit: `totalEmissiveRadiance += vec3(.55, .80, 1.) * 1.3 * uHead;` }],
  };

  return {
    get(id: MaterialId, cut: Cut) {
      const key = `${id}|${cut}`;
      let m = cache.get(key);
      if (!m) {
        const [params, opts] = spec[id]();
        m = new MeshPhysicalMaterial({ side: cut === 'none' && id !== 'glass' ? FrontSide : DoubleSide, ...params });
        if (id === 'glass') m.side = FrontSide;
        // varying vU needs the uv attribute even without a map
        m.defines = { ...m.defines, USE_UV: '' };
        patch(m, { cut, key: id, ...opts });
        m.name = key;
        cache.set(key, m);
      }
      return m;
    },
    dispose() { cache.forEach((m) => m.dispose()); carbonMap.dispose(); },
  };
}
