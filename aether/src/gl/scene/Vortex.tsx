import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending, BufferAttribute, BufferGeometry, CylinderGeometry, ExtrudeGeometry, Float32BufferAttribute, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  Mesh, MeshStandardMaterial, OctahedronGeometry, Path, Points, ShaderMaterial, Shape, TorusGeometry, Vector3,
} from 'three';
import { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets } from '../assets';
import { U } from '../shared';
import { film, LIFT } from '../../film/state';
import { AXIS, AXIS_Y } from '../../film/camera';
import { parseNode } from '../../vehicle/vehicle.config';

const gearShape = (teeth: number, r0: number, r1: number, hole: number) => {
  const s = new Shape();
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2, w = (Math.PI * 2) / teeth;
    [[r0, 0], [r0, 0.28], [r1, 0.38], [r1, 0.7], [r0, 0.8]].forEach(([r, k], j) => {
      const x = Math.cos(a + w * k) * r, y = Math.sin(a + w * k) * r;
      if (i === 0 && j === 0) s.moveTo(x, y); else s.lineTo(x, y);
    });
  }
  s.closePath();
  s.holes.push(new Path().absarc(0, 0, hole, 0, Math.PI * 2, true));
  return s;
};
const bevel = { bevelEnabled: true, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 1, curveSegments: 14 };
const plain = (g: BufferGeometry) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; };

/** Five precision parts, unit sized. */
function parts(): { geo: BufferGeometry; size: [number, number]; share: number; color: string; metal: number; rough: number }[] {
  const washer = new Shape().absarc(0, 0, 0.5, 0, Math.PI * 2, false); washer.holes.push(new Path().absarc(0, 0, 0.27, 0, Math.PI * 2, true));
  const hex = new Shape(); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; if (i) hex.lineTo(Math.cos(a) * 0.5, Math.sin(a) * 0.5); else hex.moveTo(0.5, 0); }
  hex.closePath(); hex.holes.push(new Path().absarc(0, 0, 0.26, 0, Math.PI * 2, true));
  const plate = new Shape(); [[-0.6, -0.2], [-0.15, -0.42], [0.5, -0.3], [0.62, 0.12], [0.1, 0.4], [-0.45, 0.22]].forEach(([x, y], i) => (i ? plate.lineTo(x, y) : plate.moveTo(x, y))); plate.closePath();
  const bolt = mergeGeometries([plain(new CylinderGeometry(0.12, 0.12, 0.8, 16)), plain(new CylinderGeometry(0.24, 0.24, 0.17, 6).translate(0, 0.46, 0)), plain(new TorusGeometry(0.125, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, -0.2, 0)), plain(new TorusGeometry(0.125, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, -0.27, 0)), plain(new TorusGeometry(0.125, 0.012, 6, 16).rotateX(Math.PI / 2).translate(0, -0.34, 0))]);
  return [
    { geo: plain(new ExtrudeGeometry(washer, { depth: 0.07, ...bevel })), size: [0.04, 0.16], share: 0.22, color: '#aeb2b5', metal: 1, rough: 0.24 },
    { geo: plain(new ExtrudeGeometry(gearShape(22, 0.42, 0.5, 0.2), { depth: 0.12, ...bevel })), size: [0.06, 0.28], share: 0.12, color: '#8e9296', metal: 1, rough: 0.3 },
    { geo: plain(new ExtrudeGeometry(hex, { depth: 0.24, ...bevel })), size: [0.03, 0.11], share: 0.18, color: '#9a9ca0', metal: 1, rough: 0.28 },
    { geo: plain(new ExtrudeGeometry(plate, { depth: 0.035, ...bevel })), size: [0.06, 0.24], share: 0.14, color: '#0d0e10', metal: 0.3, rough: 0.34 },
    { geo: bolt, size: [0.05, 0.15], share: 0.13, color: '#a4a19b', metal: 1, rough: 0.26 },
    { geo: plain(new OctahedronGeometry(0.5, 0).scale(1, 0.42, 0.3)), size: [0.03, 0.14], share: 0.15, color: '#c3c7ca', metal: 1, rough: 0.2 },
  ];
}

const PATH = `
uniform float uSpin, uAlign, uOut, uTime, uOn;
uniform vec3 uAx, uSd; uniform float uAy;
/** Position on the controlled vortex, tightening toward the vehicle, then a direct run to the target. */
vec3 vortexPath(vec4 s, vec3 target, out float k){
  float d = mix(7., 66., s.x);
  float r = mix(1.0, 9., pow(s.y, 1.9));
  // three streams wind around the flight axis, a quarter of the matter drifts between them
  float arm = floor(s.z * 3.) / 3. + pow(abs(fract(s.z * 3.) * 2. - 1.), 2.2) * sign(fract(s.z * 3.) - .5) * .13;
  float a = mix(arm, s.z, step(.76, s.w)) * 6.28318 + d * .13 + r * .16 + uSpin * (2.6 / (.55 + r * .28)) + uTime * .035 / (.4 + r * .2);
  vec3 p = uAx * d + uSd * cos(a) * r + vec3(0., uAy + sin(a) * r * .8, 0.);
  // parts near the car leave first
  float t0 = s.x * .45 + s.w * .22;
  k = smoothstep(0., 1., clamp((uAlign - t0) / .34, 0., 1.));
  vec3 mid = mix(p, target, .55) + vec3(0., .8, 0.) * (s.w - .3) + uSd * (s.y - .5) * 1.6;
  return mix(mix(p, mid, k), mix(mid, target, k), k);
}`;

export function Vortex({ assets, instances, particles }: { assets: Assets; instances: number; particles: number }) {
  const { group, own } = useMemo(() => {
    const own = {
      uSpin: { value: 0 }, uAlign: { value: 0 }, uOut: { value: 0 }, uOn: { value: 0 },
      uAx: { value: new Vector3(...AXIS) }, uSd: { value: new Vector3(-AXIS[2], 0, AXIS[0]) }, uAy: { value: AXIS_Y },
    };
    const uniforms = { ...own, uTime: U.uTime, uRes: U.uRes };
    // targets are sampled on the real vehicle surface
    const samplers: MeshSurfaceSampler[] = [], weight: number[] = [];
    assets.vehicle.updateMatrixWorld(true);
    assets.vehicle.traverse((o) => {
      const id = o instanceof Mesh ? parseNode(o.name) : null;
      if (!(o instanceof Mesh) || !id || !((id.group === 'body' && id.material === 'paint') || (id.group === 'canopy' && id.material === 'glass') || id.part === 'front__tyre' || id.part === 'rear__tyre')) return;
      const src = o.geometry.getAttribute('position'), v = new Vector3(), f = new Float32Array(src.count * 3);
      for (let i = 0; i < src.count; i++) v.fromBufferAttribute(src, i).applyMatrix4(o.matrixWorld).toArray(f, i * 3);
      const g = new BufferGeometry(); g.setAttribute('position', new Float32BufferAttribute(f, 3)); g.setIndex(o.geometry.index);
      g.computeBoundingBox();
      const s = g.boundingBox!.getSize(v);
      samplers.push(new MeshSurfaceSampler(new Mesh(g)).build()); weight.push(s.x * s.y + s.x * s.z + s.y * s.z);
    });
    const tot = weight.reduce((a, b) => a + b, 0);
    let seed = 9001;
    const r = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
    const tmp = new Vector3();
    const target = () => {
      let k = r() * tot, i = 0;
      while (i < weight.length - 1 && (k -= weight[i]) > 0) i++;
      samplers[i].sample(tmp); tmp.y += LIFT;
      return tmp;
    };

    const group = new Group();
    for (const part of parts()) {
      const n = Math.round(instances * part.share * 4);
      const g = new InstancedBufferGeometry();
      g.setAttribute('position', part.geo.getAttribute('position')); g.setAttribute('normal', part.geo.getAttribute('normal'));
      const sd = new Float32Array(n * 4), tg = new Float32Array(n * 3), ax = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) {
        sd.set([r(), r(), r(), r()], i * 4); target().toArray(tg, i * 3);
        const u = r() * 2 - 1, t = r() * 6.2832, q = Math.sqrt(1 - u * u);
        ax.set([q * Math.cos(t), u, q * Math.sin(t), part.size[0] + (part.size[1] - part.size[0]) * Math.pow(r(), 1.7)], i * 4);
      }
      g.setAttribute('aSeed', new InstancedBufferAttribute(sd, 4)); g.setAttribute('aTarget', new InstancedBufferAttribute(tg, 3)); g.setAttribute('aAxis', new InstancedBufferAttribute(ax, 4));
      g.instanceCount = n;
      const m = new MeshStandardMaterial({ color: part.color, metalness: part.metal, roughness: part.rough });
      m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, uniforms);
        s.vertexShader = s.vertexShader
          .replace('#include <common>', `#include <common>
            attribute vec4 aSeed, aAxis; attribute vec3 aTarget; varying float vShade;
            ${PATH}
            vec3 rotA(vec3 v, vec3 a, float t){ float c = cos(t), s = sin(t); return v * c + cross(a, v) * s + a * dot(a, v) * (1. - c); }`)
          .replace('#include <beginnormal_vertex>', `
            float ak; vec3 ap = vortexPath(aSeed, aTarget, ak);
            float ang = aSeed.w * 40. + (uTime * .12 + uSpin * 3.) * (aSeed.y * 2. - 1.) * (1. - ak);
            vec3 objectNormal = rotA(normal, aAxis.xyz, ang);`)
          .replace('#include <begin_vertex>', `
            float gone = smoothstep(aSeed.w * .7, aSeed.w * .7 + .3, uOut);
            float sc = aAxis.w * mix(1., .42, ak) * (1. - gone) * uOn;
            float dc = distance(ap, cameraPosition);
            vec3 transformed = ap + rotA(position, aAxis.xyz, ang) * sc * smoothstep(.5, 3.2, dc);
            vShade = smoothstep(44., 8., dc);`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;')
          .replace('#include <opaque_fragment>', '#include <opaque_fragment>\ngl_FragColor.rgb *= vShade;');
      };
      const mesh = new Mesh(g, m); mesh.frustumCulled = false;
      group.add(mesh);
    }

    // titanium dust between the parts, same path
    const n = particles;
    const g = new BufferGeometry(), sd = new Float32Array(n * 4), tg = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { sd.set([r(), r(), r(), r()], i * 4); target().toArray(tg, i * 3); }
    g.setAttribute('position', new BufferAttribute(tg, 3)); g.setAttribute('aSeed', new BufferAttribute(sd, 4));
    const pts = new Points(g, new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms,
      vertexShader: `attribute vec4 aSeed; uniform vec2 uRes; varying float vA; ${PATH}
        void main(){ float k; vec3 p = vortexPath(aSeed, position, k); vec4 mv = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z;
          float s = mix(.005, .014, fract(aSeed.w * 7.)) * uRes.y * projectionMatrix[1][1] * .5 / max(d, .05);
          float tw = .6 + .4 * sin(uTime * 1.2 * aSeed.y + aSeed.w * 80.);
          gl_PointSize = clamp(s, 1.2, 26.); vA = uOn * tw * min(1., s / 1.2) * mix(2., 1.1, k) / (1. + s * s * .02) * smoothstep(.1, .5, d) * smoothstep(48., 6., d) * (1. - smoothstep(aSeed.y * .6, aSeed.y * .6 + .4, uOut)); }`,
      fragmentShader: `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.74,.86,1.) * exp(-d * d * 3.) * smoothstep(1., .7, d) * vA, 1.); }`,
    }));
    pts.frustumCulled = false;
    group.add(pts);
    return { group, own };
  }, [assets, instances, particles]);

  useFrame(() => {
    group.visible = film.vortex > 0 && film.vortexOut < 1;
    own.uOn.value = film.vortex; own.uSpin.value = film.vortexSpin * 2.2; own.uAlign.value = film.align; own.uOut.value = film.vortexOut;
  });
  return <primitive object={group} />;
}
