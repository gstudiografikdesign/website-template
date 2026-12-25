import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Points, ShaderMaterial } from 'three';
import { film } from '../../film/state';
import { AXIS, AXIS_Y } from '../../film/camera';
import { U } from '../shared';

const rand = (s: number) => { let a = s; return () => ((a = (a * 16807) % 2147483647) / 2147483647); };

/** Distant stars plus cosmic dust along the flight axis. Both are plain GPU points. */
export function Stars({ count }: { count: number }) {
  const { stars, dust } = useMemo(() => {
    const r = rand(77);
    const ns = Math.round(count * 0.4), nd = Math.round(count * 0.22);
    const mk = (n: number, fill: (p: Float32Array, a: Float32Array, i: number) => void, vs: string, fs: string) => {
      const p = new Float32Array(n * 3), a = new Float32Array(n * 2);
      for (let i = 0; i < n; i++) fill(p, a, i);
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(p, 3)); g.setAttribute('aS', new BufferAttribute(a, 2));
      const m = new Points(g, new ShaderMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, uniforms: { uTime: U.uTime, uRes: U.uRes, uK: { value: 1 } }, vertexShader: vs, fragmentShader: fs }));
      m.frustumCulled = false; m.renderOrder = -50;
      return m;
    };
    const stars = mk(ns, (p, a, i) => {
      const u = r() * 2 - 1, t = r() * 6.2832, s = Math.sqrt(1 - u * u);
      p.set([s * Math.cos(t) * 1500, u * 1500, s * Math.sin(t) * 1500], i * 3);
      a.set([Math.pow(r(), 9), r()], i * 2);
    }, `attribute vec2 aS; uniform float uTime, uK; uniform vec2 uRes; varying float vA; varying float vT;
        void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.);
          float s = mix(1.1, 3.4, aS.x) * uRes.y / 1100.; gl_PointSize = max(s, 1.2); vT = aS.y;
          vA = uK * mix(.10, 1.6, aS.x) * (.85 + .15 * sin(uTime * (.5 + aS.y) + aS.y * 40.)) * min(1., s / 1.2) * smoothstep(-.02, .12, position.y / 1500. + .1); }`,
      `varying float vA, vT; void main(){ float d = length(gl_PointCoord - .5) * 2.; float k = exp(-d * d * 4.) * smoothstep(1., .6, d);
          gl_FragColor = vec4(mix(vec3(.72,.85,1.), vec3(1.,.95,.88), vT) * k * vA, 1.); }`);
    const dust = mk(nd, (p, a, i) => {
      const t = r() * 6.2832, q = 0.25 + Math.pow(r(), 0.6) * 7, z = -6 + r() * 78;
      const sx = Math.cos(t) * q, sy = Math.sin(t) * q;
      p.set([AXIS[0] * z - AXIS[2] * sx, AXIS_Y + sy, AXIS[2] * z + AXIS[0] * sx], i * 3);
      a.set([r(), r()], i * 2);
    }, `attribute vec2 aS; uniform float uTime, uK; uniform vec2 uRes; varying float vA;
        void main(){ vec3 q = position + vec3(sin(uTime * .05 + aS.x * 30.), cos(uTime * .04 + aS.y * 30.), sin(uTime * .045 + aS.y * 17.)) * .22;
          vec4 mv = viewMatrix * vec4(q, 1.); gl_Position = projectionMatrix * mv; float d = -mv.z;
          float s = mix(.004, .013, aS.x * aS.x) * uRes.y * projectionMatrix[1][1] * .5 / max(d, .05);
          gl_PointSize = clamp(s, 1., 46.); vA = uK * min(1., s) * .30 / (1. + s * s * .010) * smoothstep(.15, .7, d) * smoothstep(26., 8., d); }`,
      `varying float vA; void main(){ float d = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(.66,.80,.95) * smoothstep(1., .1, d) * vA, 1.); }`);
    return { stars, dust };
  }, [count]);
  useFrame(() => {
    (stars.material as ShaderMaterial).uniforms.uK.value = film.stars; stars.visible = film.stars > 0.01;
    (dust.material as ShaderMaterial).uniforms.uK.value = film.dust; dust.visible = film.dust > 0.01;
  });
  return <><primitive object={stars} /><primitive object={dust} /></>;
}
