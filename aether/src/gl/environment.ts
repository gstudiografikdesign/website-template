import { BackSide, BoxGeometry, Color, DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type Texture, type WebGLRenderer } from 'three';
import noise from './glsl/noise.glsl?raw';
import sky from './glsl/sky.glsl?raw';
import { U } from './shared';

type Box = { pos: [number, number, number]; size: [number, number]; power: number; tint?: string };

function lightStage(boxes: Box[], floor: string, ambient: string) {
  const s = new Scene();
  s.add(new Mesh(new BoxGeometry(60, 30, 60), new MeshBasicMaterial({ color: ambient, side: BackSide })));
  const f = new Mesh(new PlaneGeometry(60, 60), new MeshBasicMaterial({ color: floor }));
  f.rotation.x = -Math.PI / 2; f.position.y = -3; s.add(f);
  for (const b of boxes) {
    // soft edged panels read as real diffusers in the paint
    const m = new Mesh(new PlaneGeometry(...b.size), new ShaderMaterial({
      side: DoubleSide, transparent: true, depthWrite: false,
      uniforms: { c: { value: new Color(b.tint ?? '#eaf2ff').multiplyScalar(b.power) } },
      vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying vec2 v; uniform vec3 c; void main(){ vec2 e = smoothstep(vec2(1.), vec2(.62), abs(v)); gl_FragColor = vec4(c, e.x * e.y); }',
    }));
    m.position.set(...b.pos); m.lookAt(0, 0, 0); s.add(m);
  }
  return s;
}

/** Dark studio: one long overhead diffuser, two low rim strips, a cold kicker front and back. */
const studio = () => lightStage([
  { pos: [0, 11, 1.5], size: [26, 3.4], power: 7.5 },
  { pos: [2, 9, -9], size: [22, 0.9], power: 9 },
  { pos: [-1, 3.2, 14], size: [24, 1.1], power: 5.5, tint: '#dcebff' },
  { pos: [0, 2.6, -14], size: [24, 0.8], power: 6, tint: '#cfe6ff' },
  { pos: [15, 4.5, 5], size: [5, 1.6], power: 5, tint: '#ffffff' },
  { pos: [-15, 5, -4], size: [7, 1.4], power: 6, tint: '#c3e0ff' },
  { pos: [0, -2.7, 0], size: [40, 40], power: 0.05, tint: '#b9cfe2' },
], '#0a0c0f', '#12161b');

/** White hall: broad overhead field with dark breaks that keep the body lines readable. */
const hall = () => lightStage([
  { pos: [0, 12, 0], size: [34, 15], power: 2.3, tint: '#ffffff' },
  { pos: [0, 6, 17], size: [40, 5], power: 1.7, tint: '#ffffff' },
  { pos: [0, 6, -17], size: [40, 5], power: 1.7, tint: '#f4f9ff' },
  { pos: [18, 5, 0], size: [18, 5], power: 1.5, tint: '#ffffff' },
  { pos: [-18, 5, 0], size: [18, 5], power: 1.5, tint: '#ffffff' },
], '#8d9094', '#3c4044');

export function buildEnvironments(gl: WebGLRenderer) {
  const pm = new PMREMGenerator(gl);
  const bake = (s: Scene, sigma: number) => {
    const rt = pm.fromScene(s, sigma, 0.1, 100);
    s.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); o.material.dispose(); } });
    return rt;
  };
  const a = bake(studio(), 0.01);

  const ds = new Scene();
  ds.add(new Mesh(new SphereGeometry(40, 48, 32), new ShaderMaterial({
    side: BackSide,
    uniforms: { uSunDir: U.uSunDir, uEclipse: { value: 0.16 }, uMoon: { value: 1 }, uDawn: { value: 1 }, uWhite: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; ${noise}\n${sky}
      void main(){ vec3 n = normalize(d); vec3 c = skyColor(n) * 1.35;
        if (n.y < 0.) c = mix(c, dawnSky(reflect(n, vec3(0,1,0))) * .34, smoothstep(0., -.12, n.y));
        // the ranges on both sides give the paint a horizon line
        float m = .055 + .05 * vnoise2(vec2(atan(n.x, n.z) * 5., 3.)) ; float side = smoothstep(.25, .6, abs(n.z));
        if (n.y > 0.) c = mix(c, vec3(.16,.175,.20), (1. - smoothstep(m * .8, m, n.y)) * side);
        gl_FragColor = vec4(c, 1.); }`,
  })));
  const b = bake(ds, 0);
  const c = bake(hall(), 0.02);
  const all = [a, b, c];
  pm.dispose();
  return { textures: all.map((r) => r.texture as Texture), dispose: () => all.forEach((r) => r.dispose()) };
}
