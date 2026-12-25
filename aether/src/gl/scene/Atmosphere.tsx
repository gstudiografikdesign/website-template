import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, CylinderGeometry, DoubleSide, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, PlaneGeometry, ShaderMaterial, TorusGeometry, BoxGeometry, NormalBlending } from 'three';
import noise from '../glsl/noise.glsl?raw';
import sky from '../glsl/sky.glsl?raw';
import { MIRROR_LAYER, U } from '../shared';
import { film } from '../../film/state';
import { TRAVEL } from '../../film/timeline';

/** Headlight cones in mist, and the restrained horizontal flare of the LED blades. */
export function Beams() {
  const g = useMemo(() => {
    const group = new Group();
    const cone = new CylinderGeometry(1.55, 0.05, 15, 40, 24, true);
    cone.translate(0, 7.5, 0); cone.rotateZ(-Math.PI / 2);
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, uniforms: U,
      vertexShader: 'varying vec3 vP, vW, vN; void main(){ vP = position; vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `varying vec3 vP, vW, vN; uniform float uBeam, uTime, uDist; ${noise}
        void main(){ vec3 V = normalize(cameraPosition - vW); float x = vP.x / 15.;
          float f = pow(abs(dot(normalize(vN), V)), 2.2);
          float mist = .35 + 1.1 * smoothstep(.25, .8, fbm3(vec3((vW.x + uDist) * .55 - uTime * .10, vW.y * 1.1 - uTime * .03, vW.z * .8)));
          float a = f * mist * exp(-x * 4.2) * smoothstep(0., .015, x) * smoothstep(.02, .35, vW.y) * smoothstep(.2, 1.6, distance(vW, cameraPosition));
          gl_FragColor = vec4(vec3(.72, .87, 1.) * a * uBeam * .34, 1.); }`,
    });
    for (const z of [-0.7, 0.7]) { const c = new Mesh(cone, m); c.position.set(2.1, 0.4, z); c.rotation.z = -0.022; c.rotation.y = z > 0 ? -0.02 : 0.02; c.renderOrder = 8; group.add(c); }

    const fl = new ShaderMaterial({
      transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending, uniforms: U,
      vertexShader: `varying vec2 v; varying float k; void main(){ v = uv * 2. - 1.; vec4 c = modelMatrix * vec4(0., 0., 0., 1.); vec3 t = normalize(cameraPosition - c.xyz); k = smoothstep(.15, .95, t.x);
        vec4 mv = viewMatrix * c; mv.xy += position.xy; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 v; varying float k; uniform float uHead, uDawn, uWhite; void main(){
          float core = exp(-dot(v * vec2(5.5, 3.2), v * vec2(5.5, 3.2)) * 2.4) * .16; float line = exp(-abs(v.y) * 70.) * exp(-abs(v.x) * 3.4) * .30;
          gl_FragColor = vec4(vec3(.62, .82, 1.) * (core + line) * smoothstep(1., .75, abs(v.x)) * smoothstep(.62, 1., uHead) * k * (1. - uDawn * .75) * (1. - uWhite), 1.); }`,
    });
    for (const z of [-0.56, 0.56]) { const q = new Mesh(new PlaneGeometry(3.4, 1.0), fl); q.position.set(2.2, 0.42, z); q.renderOrder = 9; q.frustumCulled = false; group.add(q); }
    return group;
  }, []);
  useFrame(() => { g.visible = film.head > 0.4 && film.white < 0.98; g.position.y = film.lift; });
  return <primitive object={g} />;
}

/** Low mist banks and the wake the car pulls out of them. */
export function Mist({ amount }: { amount: number }) {
  const { mesh, own } = useMemo(() => {
    const nb = Math.round(46 * amount), nw = Math.round(130 * amount), n = nb + nw;
    const base = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry(); g.index = base.index; g.setAttribute('position', base.getAttribute('position') as BufferAttribute);
    const a = new Float32Array(n * 4), k = new Float32Array(n);
    let s = 5; const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { a.set([r(), r(), r(), r()], i * 4); k[i] = i < nb ? 0 : 1; }
    g.setAttribute('aS', new InstancedBufferAttribute(a, 4)); g.setAttribute('aK', new InstancedBufferAttribute(k, 1)); g.instanceCount = n;
    const own = { uMist: { value: 0 }, uWake: { value: 0 } };
    const m = new ShaderMaterial({
      transparent: true, depthWrite: false, blending: NormalBlending, uniforms: { ...U, ...own },
      vertexShader: `attribute vec4 aS; attribute float aK; uniform float uTime, uDist, uMist, uWake; varying vec2 v; varying float vA, vSeed; varying vec3 vW;
        void main(){ v = position.xy * 2.; vSeed = aS.w; vec3 c; vec2 sz; float al;
          if (aK < .5) { // drifting banks, parted around the car
            float L = 90.; c = vec3(mod(aS.x * L - uDist + uTime * .12, L) - L * .55, .25 + aS.z * .5, (aS.y - .5) * 46.);
            float side = c.z < 0. ? -1. : 1.; float near = exp(-c.x * c.x * .05) * exp(-abs(c.z) * .35); c.z += side * near * 3.2;
            sz = vec2(9. + aS.w * 9., 1.1 + aS.z * 1.5); al = uMist * .17 * smoothstep(1.2, 4., length(c.xz)); }
          else { // spray lifted by the tyres, age is measured in travelled metres
            float L = 26.; float age = fract(aS.x + uDist / L); float side = aS.y < .5 ? -1. : 1.;
            c = vec3(-1.7 - age * L, .12 + age * (.5 + aS.z * 1.3), side * (.85 + age * (1.6 * aS.w + .4)) + (aS.z - .5) * age * 1.5);
            sz = vec2(.7 + age * 5.5, .35 + age * 1.9); al = uWake * .16 * smoothstep(0., .06, age) * pow(1. - age, 1.6); }
          vec4 mv = viewMatrix * vec4(c, 1.); al *= smoothstep(.8, 3.6, -mv.z); mv.xy += position.xy * sz; vA = al; vW = c;
          gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 v; varying float vA, vSeed; varying vec3 vW; uniform float uTime, uBeam; ${noise}\n${sky}
        void main(){ float d = dot(v, v); if (d > 1. || vA < .002) discard;
          float n = fbm3(vec3(v * vec2(1.7, 1.1) + vSeed * 31., uTime * .05 + vSeed * 7.));
          float a = pow(1. - d, 1.5) * smoothstep(.22, .78, n) * vA * 2.;
          vec3 dir = normalize(vW - cameraPosition); vec3 c = airColor(normalize(vec3(dir.x, .05, dir.z))) * 1.05 + vec3(.05, .066, .082) * (1. - uDawn) * (.4 + uBeam * exp(-abs(vW.x - 4.) * .16));
          gl_FragColor = vec4(c, a); }`,
    });
    const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 7;
    return { mesh, own };
  }, [amount]);
  useFrame(() => { own.uMist.value = film.mist; own.uWake.value = film.wake; mesh.visible = film.mist + film.wake > 0.01; });
  return <primitive object={mesh} />;
}

/** The arrival hall: a colonnade of slender blades around the stone inlay and one light ring above. */
export function Hall() {
  const g = useMemo(() => {
    const group = new Group();
    const mat = (ring: boolean) => new ShaderMaterial({
      uniforms: U,
      vertexShader: `varying vec3 vW, vN; void main(){ vec4 p = vec4(position, 1.); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 w = modelMatrix * p; vW = w.xyz; vN = normalize(mat3(modelMatrix) * n); gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `varying vec3 vW, vN; uniform float uFog, uPlatform; ${noise}\n${sky}
        void main(){ vec3 N = normalize(vN); vec3 V = normalize(vW - cameraPosition);
          ${ring ? 'vec3 c = vec3(1.35);' : `float l = .60 + .26 * N.y + .20 * max(dot(N, normalize(vec3(.4, .3, .85))), 0.); l *= mix(.86, 1., smoothstep(0., 2.6, vW.y));
          vec3 c = vec3(.93, .945, .965) * l;`}
          vec3 a = airColor(normalize(vec3(V.x, max(V.y, .02), V.z)));
          float f = 1. - exp(-distance(vW, cameraPosition) * ${ring ? '.012' : '.028'}); f = max(f, 1. - smoothstep(.25, .9, uWhite));
          // blades between the visitor and the car step aside, whatever the orbit or screen format
          float front = dot(normalize(vW.xz), normalize(cameraPosition.xz)) * step(uPlatform, 12.); f = max(f, smoothstep(-.05, .3, front)); if (front > .3 && vW.y < 13.) discard;
          gl_FragColor = vec4(mix(c, a, f), 1.); }`,
    });
    const n = 72, blades = new InstancedMesh(new BoxGeometry(0.16, 13, 1.7), mat(false), n), m = new Matrix4(), t = new Matrix4();
    let k = 0;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, gate = Math.min(a, Math.PI * 2 - a) < 0.3 || Math.abs(a - Math.PI) < 0.3;
      if (gate) continue; // the road enters and leaves here
      blades.setMatrixAt(k++, t.makeRotationY(-a).multiply(m.makeTranslation(20, 6.5, 0)).multiply(new Matrix4().makeRotationY(Math.PI / 2 + 0.5)));
    }
    blades.count = k; blades.frustumCulled = false; blades.layers.enable(MIRROR_LAYER);
    const ring = new Mesh(new TorusGeometry(8.6, 0.09, 10, 160), mat(true)); ring.rotation.x = Math.PI / 2; ring.position.y = 7.2; ring.layers.enable(MIRROR_LAYER);
    group.add(blades, ring);
    return group;
  }, []);
  useFrame(() => { g.visible = film.platform > 0.5 && film.white > 0.25; g.position.x = TRAVEL - film.dist; });
  return <primitive object={g} />;
}
