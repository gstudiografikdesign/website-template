import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, LinearFilter, LinearMipmapLinearFilter, MathUtils, Mesh, NoColorSpace, PerspectiveCamera, RedFormat, ShaderMaterial, Vector3 } from 'three';
import noise from '../glsl/noise.glsl?raw';
import sky from '../glsl/sky.glsl?raw';
import { MIRROR_LAYER, U } from '../shared';
import { clamp, film, live, type Film } from '../../film/state';
import { AXIS, AXIS_Y } from '../../film/camera';
import { TRAVEL } from '../../film/timeline';

interface Props {
  lines: string[];
  portrait?: string[];
  tin: keyof Film; tout: keyof Film;
  /** share of the visible width, landscape and portrait */
  width: [number, number];
  /** offset in view heights, landscape and portrait */
  y?: [number, number];
  /** metres behind the camera target object, evaluated per frame */
  depth?: (cam: PerspectiveCamera) => number;
  /** real object inside the landscape instead of a camera bound plane */
  world?: { z: number; x: number; at: number };
  color?: string; power?: number; mirror?: boolean; intro?: boolean; align?: 'left' | 'center';
}

const FONT = '"Aether Display"';
const EM = 1, LEAD = 0.9, ASC = 0.76, TRACK = -0.022;

/** Lay out glyph quads in em units and bake the glyphs into one red channel atlas. */
function layout(lines: string[], maxWidth: number, align: 'left' | 'center') {
  const c = document.createElement('canvas'), x = c.getContext('2d')!;
  x.font = `100px ${FONT}`;
  const rows = lines.map((l) => {
    let pen = 0;
    const glyphs = [...l].map((ch, i) => {
      if (i) pen += (x.measureText(l[i - 1] + ch).width - x.measureText(l[i - 1]).width - x.measureText(ch).width) / 100 + TRACK;
      const g = { ch, x: pen, w: x.measureText(ch).width / 100 };
      pen += g.w;
      return g;
    });
    return { glyphs, w: pen };
  });
  const W = Math.max(...rows.map((r) => r.w)), pad = 0.06, cell = 1.12;
  const px = Math.floor(maxWidth / (W + pad * 2));
  c.width = Math.ceil((W + pad * 2) * px); c.height = Math.ceil(cell * lines.length * px);
  x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff';
  x.font = `${px}px ${FONT}`; x.textBaseline = 'alphabetic';
  const pos: number[] = [], uv: number[] = [], info: number[] = [], idx: number[] = [];
  const H = LEAD * (lines.length - 1) + ASC;
  let n = 0;
  rows.forEach((r, li) => {
    const x0 = align === 'left' ? -W / 2 : -r.w / 2, base = H / 2 - ASC - li * LEAD;
    r.glyphs.forEach((g, gi) => {
      x.fillText(g.ch, (pad + g.x) * px, (cell * li + 0.9) * px);
      if (g.ch === ' ') return;
      const l = g.x - 0.03, rr = g.x + g.w + 0.03, lo = -0.16, hi = 0.88;
      for (const [qx, qy] of [[l, lo], [rr, lo], [rr, hi], [l, hi]]) {
        pos.push(x0 + qx, base + qy, 0);
        uv.push(((pad + qx) * px) / c.width, 1 - ((cell * li + 0.9 - qy) * px) / c.height);
        info.push(li, gi / Math.max(1, r.glyphs.length - 1), base);
      }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3); n += 4;
    });
  });
  const geo = new BufferGeometry();
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  geo.setAttribute('aInfo', new BufferAttribute(new Float32Array(info), 3));
  geo.setIndex(idx);
  const tex = new CanvasTexture(c);
  tex.format = RedFormat; tex.colorSpace = NoColorSpace; tex.generateMipmaps = true; tex.minFilter = LinearMipmapLinearFilter; tex.magFilter = LinearFilter; tex.anisotropy = 8;
  return { geo, tex, W, H };
}

const V = new Vector3(), F = new Vector3();

export function Type3D({ lines, portrait, tin, tout, width, y = [0, 0], depth, world, color = '#F5F5F3', power = 0.92, mirror, intro, align = 'left', atlas }: Props & { atlas: number }) {
  const size = useThree((s) => s.size);
  const tall = size.width / size.height < 0.9;
  const set = tall && portrait ? portrait : lines;
  const { mesh, own, W, H, tex } = useMemo(() => {
    const l = layout(set, atlas, align);
    const own = { tA: { value: l.tex }, uIn: { value: 0 }, uOut: { value: 0 }, uC: { value: new Color(color).multiplyScalar(power) }, uRows: { value: set.length }, uAir: { value: world ? 1 : 0 } };
    const m = new ShaderMaterial({
      transparent: true, depthWrite: true, uniforms: { ...own, ...U },
      vertexShader: `attribute vec3 aInfo; varying vec2 vUv; varying float vY; varying vec3 vW; uniform float uIn, uOut, uRows;
        float ease(float t){ t = clamp(t, 0., 1.); return 1. - pow(1. - t, 4.); }
        void main(){ vUv = uv;
          float d = aInfo.y * .46 + aInfo.x / uRows * .24;
          float a = ease((uIn * 1. - d * .72) / .496), b = clamp((uOut - d * .72) / .496, 0., 1.); b = b * b * b;
          vec3 p = position; p.y += (a - 1.) * 1.06 + b * 1.06;
          vY = p.y - aInfo.z;                       // height above the baseline, masked per line
          vec4 w = modelMatrix * vec4(p, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec2 vUv; varying float vY; varying vec3 vW; uniform sampler2D tA; uniform vec3 uC; uniform float uAir, uFog;
        ${noise}\n${sky}
        void main(){ if (vY < -.17 || vY > .89) discard;
          float s = texture2D(tA, vUv).r, w = fwidth(s) * .7 + .001; float al = smoothstep(.5 - w, .5 + w, s);
          if (al < .02) discard;
          vec3 c = uC;
          if (uAir > .5) { vec3 v = normalize(vW - cameraPosition); c = mix(c * (.55 + .5 * uDawn), airColor(normalize(vec3(v.x, max(v.y, .02), v.z))), 1. - exp(-distance(vW, cameraPosition) * uFog * .9)); }
          gl_FragColor = vec4(c, al); }`,
    });
    const mesh = new Mesh(l.geo, m); mesh.frustumCulled = false; mesh.renderOrder = 1;
    if (mirror) mesh.layers.enable(MIRROR_LAYER);
    return { mesh, own, W: l.W, H: l.H, tex: l.tex };
  }, [set, atlas, align, color, power, mirror, world]);
  useEffect(() => () => { mesh.geometry.dispose(); (mesh.material as ShaderMaterial).dispose(); tex.dispose(); }, [mesh, tex]);

  useFrame(({ camera, size: s }) => {
    const cam = camera as PerspectiveCamera;
    const i = intro ? Math.max(film[tin], clamp((live.intro - 0.35) / 0.65)) : film[tin];
    const o = Math.max(film[tout], Math.min(1, live.configure * 1.6)); // leaves through the same mask when the configurator opens
    mesh.visible = i > 0 && o < 1;
    if (!mesh.visible) return;
    own.uIn.value = i; own.uOut.value = o;
    const aspect = s.width / s.height, w = aspect < 0.9 ? 1 : 0;
    if (world) {
      const D = 92, vis = 2 * D * Math.tan(MathUtils.degToRad(53.13 / 2)) * aspect;
      const k = (vis * width[w]) / W;
      mesh.scale.setScalar(k);
      mesh.position.set(world.x + w * 5 + world.at * TRAVEL - film.dist, (H * k) / 2 + 1.2, world.z);
      mesh.rotation.set(0, 0, 0);
      return;
    }
    const D = depth!(cam);
    const vh = 2 * D * Math.tan(MathUtils.degToRad(cam.fov / 2)), vw = vh * aspect;
    const k = Math.min((vw * width[w]) / W, (vh * 0.8) / H);
    F.set(0, 0, -1).applyQuaternion(cam.quaternion);
    V.set(0, y[w] * vh, 0).applyQuaternion(cam.quaternion);
    mesh.position.copy(cam.position).addScaledVector(F, D).add(V);
    mesh.quaternion.copy(cam.quaternion);
    mesh.scale.setScalar(k * EM);
  });
  return <primitive object={mesh} />;
}

const toCar = (extra: number) => (cam: PerspectiveCamera) => Math.hypot(cam.position.x, cam.position.y - 0.6, cam.position.z) + extra;
const toShard = (cam: PerspectiveCamera) => Math.max(1.4, Math.hypot(cam.position.x - AXIS[0] * film.fragD, cam.position.y - AXIS_Y, cam.position.z - AXIS[2] * film.fragD) + 1.7);
const LANDSCAPE = { z: -80, x: 15, at: 0.86 };

export function Headlines({ atlas }: { atlas: number }) {
  return (
    <>
      <Type3D atlas={atlas} intro lines={['EVERYTHING', 'BEGINS WITH', 'NOTHING.']} tin="t1i" tout="t1o" width={[0.74, 0.82]} y={[0.03, 0.14]} depth={toShard} power={0.8} />
      <Type3D atlas={atlas} lines={['MATTER', 'FINDS PURPOSE.']} portrait={['MATTER', 'FINDS', 'PURPOSE.']} tin="t2i" tout="t2o" width={[0.84, 0.82]} depth={() => 5.2} />
      <Type3D atlas={atlas} lines={['ENGINEERED', 'FROM THE', 'IMPOSSIBLE.']} tin="t3i" tout="t3o" width={[0.74, 0.82]} y={[0.15, 0.24]} depth={toCar(3.4)} power={0.85} />
      <Type3D atlas={atlas} lines={['POWER,', 'REDEFINED.']} tin="t4i" tout="t4o" width={[0.86, 0.82]} y={[0.06, 0.22]} depth={() => 3.4} power={0.85} />
      <Type3D atlas={atlas} lines={['IT’S ALIVE.']} portrait={['IT’S', 'ALIVE.']} tin="t5i" tout="t5o" width={[0.84, 0.82]} y={[0.3, 0.25]} depth={toCar(7)} mirror power={0.95} />
      <Type3D atlas={atlas} lines={['BEYOND', 'GRAVITY.']} tin="t6i" tout="t6o" width={[0.62, 0.8]} world={LANDSCAPE} mirror power={1.15} />
      <Type3D atlas={atlas} lines={['THE FUTURE', 'HAS ARRIVED.']} tin="t7i" tout="t7o" width={[0.72, 0.88]} y={[0.19, 0.27]} depth={toCar(4.5)} color="#08090a" power={1} align="center" />
    </>
  );
}
