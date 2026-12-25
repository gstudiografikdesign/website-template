import { useMemo, useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, HalfFloatType, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, PerspectiveCamera, Plane, PlaneGeometry, ShaderMaterial, Vector2, Vector3, Vector4, WebGLRenderTarget } from 'three';
import noise from '../glsl/noise.glsl?raw';
import sky from '../glsl/sky.glsl?raw';
import { MIRROR_LAYER, U } from '../shared';
import { film } from '../../film/state';
import { TYRE_CONTACTS } from '../../vehicle/vehicle.config';

const fragment = /* glsl */`
varying vec3 vW;
uniform sampler2D tMirror; uniform vec2 uRes; uniform float uTime, uGround, uRipple, uDist, uSpeed, uFog, uHead, uBeam, uLift, uTail, uPlatform;
uniform vec2 uTyre[4];
${noise}
${sky}
float box(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.)) + min(max(q.x, q.y), 0.) - r; }
void main(){
  vec3 V = normalize(vW - cameraPosition); float dist = length(vW - cameraPosition);
  vec2 p = vW.xz; float rc = length(p);
  vec2 wp = vec2(p.x + uDist, p.y);

  // ── surface normal: calm water film, contact rings, wake of the tyres ──
  vec2 n = vec2(0.);
  float calm = 1. / (1. + dist * .10);
  float e = .04;
  vec2 q = wp * vec2(.55, .9);
  float w0 = vnoise3(vec3(q, uTime * .10));
  n += vec2(vnoise3(vec3(q + vec2(e, 0.), uTime * .10)) - w0, vnoise3(vec3(q + vec2(0., e), uTime * .10)) - w0) / e * .007 * (1. - uWhite * .85);
  if (uRipple > 0. && uRipple < 1.) {
    float R = uRipple * 15.;
    for (int i = 0; i < 4; i++) {
      vec2 d = p - uTyre[i]; float l = length(d);
      float x = l - R; float env = exp(-x * x * .55) * step(0., R - l + 3.) / (1. + l * .22) * (1. - uRipple);
      float x2 = l - R * .62; env += .6 * exp(-x2 * x2 * 1.2) / (1. + l * .3) * (1. - uRipple);
      n += d / max(l, .001) * cos(l * 7.5 - uRipple * 88.) * env * .13;
    }
  }
  float behind = smoothstep(1.2, -1.5, p.x) * smoothstep(-34., -4., p.x);
  float track = exp(-pow((abs(p.y) - .85) * 1.7, 2.));
  n += (vec2(vnoise2(wp * vec2(3., 9.)), vnoise2(wp * vec2(3., 9.) + 31.)) - .5) * track * behind * uSpeed * .09;
  vec3 N = normalize(vec3(n.x, 1., n.y));

  // ── platform: honed stone inlay with concentric joints ──
  float pr = length(vec2(p.x - uPlatform, p.y));
  float inP = smoothstep(7.4, 7.36, pr);
  float aa = fwidth(pr) * 1.2 + .002;
  float joint = 0.;
  joint += smoothstep(.012 + aa, .012, abs(pr - 7.38));
  joint += smoothstep(.007 + aa, .007, abs(pr - 5.2)) * .7;
  joint += smoothstep(.007 + aa, .007, abs(pr - 3.55)) * .7;
  float rad = abs(fract(atan(p.y, p.x - uPlatform) * 24. / 6.28318) - .5) * 6.28318 / 24. * pr;
  joint += smoothstep(.005 + aa, .005, rad) * step(5.2, pr) * step(pr, 7.38) * .6;

  // ── mirror ──
  float nv = max(dot(-V, N), 0.);
  vec2 uv = gl_FragCoord.xy / uRes; uv.x = 1. - uv.x;
  vec2 off = N.xz * vec2(1.1, 1.8) * calm;
  float grain = vnoise2(wp * 2.3) * .5 + vnoise2(wp * .41) * .5;
  float lod = mix(mix(.4, 2.1, grain), 2.6 + 1.2 * inP, uWhite);
  vec4 m = vec4(0.);
  float s = exp2(lod) / uRes.y * 2.;
  m += textureLod(tMirror, uv + off, lod) * .4;
  m += textureLod(tMirror, uv + off + vec2(s, s * .5), lod) * .15; m += textureLod(tMirror, uv + off + vec2(-s, -s * .5), lod) * .15;
  m += textureLod(tMirror, uv + off + vec2(0., s * 1.4), lod) * .15; m += textureLod(tMirror, uv + off + vec2(0., -s * 1.4), lod) * .15;
  vec3 R = reflect(V, N); R.y = abs(R.y);
  vec3 refl = m.rgb + skyColor(R) * (1. - clamp(m.a, 0., 1.));
  float F0 = mix(mix(.34, .20, uDawn), mix(.10, .16, inP), uWhite);
  float F = F0 + (1. - F0) * pow(1. - nv, 5.);
  F *= mix(1., .62, uWhite);

  // ── body of the ground ──
  vec3 dark = vec3(.0035, .0040, .0048);
  float streak = vnoise2(vec2(wp.x * mix(1.2, .16, uSpeed), wp.y * 7.)) * .6 + vnoise2(vec2(wp.x * mix(6., .5, uSpeed), wp.y * 26.)) * .4;
  vec3 salt = vec3(.20, .215, .235) * (.55 + .75 * grain) * (.7 + .6 * streak * smoothstep(60., 6., dist));
  vec3 sunC = vec3(1.05, .88, .72);
  salt *= .62 + sunC * .45;
  vec3 white = vec3(.80, .815, .835) * mix(1., .93, inP) * (1. - joint * .34);
  vec3 col = mix(mix(dark, salt, uDawn), white, uWhite);

  // contact shadow, softens while the car is lifted
  float h = uLift;
  float sh = 1. - smoothstep(-.55 - h * .4, .50 + h * 1.6, box(p, vec2(2.18, .94), .5));
  float ty = 0.; for (int i = 0; i < 4; i++) ty = max(ty, 1. - smoothstep(.02, .30 + h, box(p - uTyre[i], vec2(.13, .14), .05)));
  float occ = 1. - clamp(sh * .86 / (1. + h * 1.6) + ty * .5 * (1. - h), 0., .96);
  col *= mix(1., occ, max(uDawn, uWhite) * .98);

  // lamps on the wet floor
  float ahead = p.x - 2.1;
  if (ahead > 0. && uBeam > 0.) {
    float wdt = .28 + ahead * .13;
    float pool = exp(-pow((p.y - .70) / wdt, 2.)) + exp(-pow((p.y + .70) / wdt, 2.));
    col += vec3(.70, .86, 1.) * pool * exp(-ahead * .17) * smoothstep(0., 1.8, ahead) * .11 * uBeam * (.6 + .6 * streak) * (1. - uDawn * .7);
  }
  float aft = -p.x - 2.1;
  if (aft > 0.) col += vec3(1., .03, .03) * exp(-aft * .9) * exp(-p.y * p.y * 1.1) * .035 * uTail * (1. - uWhite);

  col = col + refl * F * mix(1., mix(.55, 1., occ), uWhite);

  // atmosphere
  vec3 fd = normalize(vec3(V.x, max(V.y, .012), V.z));
  float f = 1. - exp(-dist * uFog);
  col = mix(col, airColor(fd), f);

  // the surface arrives from beneath the car outward
  float edge = uGround * uGround * 160. + uGround * 6. - 2.;
  float rv = smoothstep(edge, edge * .45 - 1., rc + (vnoise2(p * .6) - .5) * 1.6) * smoothstep(0., .12, uGround);
  gl_FragColor = vec4(mix(skyColor(fd), col, rv), 1.);
}`;

export function Ground({ scale }: { scale: number }) {
  const { gl, scene } = useThree();
  const k = useMemo(() => {
    const rt = new WebGLRenderTarget(4, 4, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, samples: 0 });
    const cam = new PerspectiveCamera(); cam.layers.set(MIRROR_LAYER);
    const mat = new ShaderMaterial({
      uniforms: { ...U, tMirror: { value: rt.texture }, uTyre: { value: TYRE_CONTACTS.map((c) => new Vector2(...c)) } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: fragment,
    });
    const g = new PlaneGeometry(5200, 5200, 26, 26); g.rotateX(-Math.PI / 2);
    const mesh = new Mesh(g, mat); mesh.renderOrder = -20; mesh.frustumCulled = false;
    return { rt, cam, mat, mesh };
  }, []);
  useEffect(() => () => { k.rt.dispose(); k.mat.dispose(); k.mesh.geometry.dispose(); }, [k]);

  const tmp = useMemo(() => ({ size: new Vector2(), plane: new Plane(), clip: new Vector4(), q: new Vector4(), m: new Matrix4(), dir: new Vector3(), up: new Vector3(), col: new Color() }), []);
  useFrame(({ camera }) => {
    const on = film.ground > 0;
    k.mesh.visible = on;
    if (!on) return;
    const main = camera as PerspectiveCamera, { cam, rt } = k;
    gl.getDrawingBufferSize(tmp.size);
    const w = Math.max(64, Math.round(tmp.size.x * scale)), h = Math.max(64, Math.round(tmp.size.y * scale));
    if (rt.width !== w || rt.height !== h) rt.setSize(w, h);

    // mirrored camera below y = 0
    main.updateMatrixWorld();
    const dir = tmp.dir.set(0, 0, -1).transformDirection(main.matrixWorld), up = tmp.up.set(0, 1, 0).transformDirection(main.matrixWorld);
    cam.position.set(main.position.x, -main.position.y, main.position.z);
    cam.up.set(up.x, -up.y, up.z);
    cam.lookAt(cam.position.x + dir.x, cam.position.y - dir.y, cam.position.z + dir.z);
    cam.updateMatrixWorld();
    cam.projectionMatrix.copy(main.projectionMatrix);
    // oblique near plane keeps everything below the floor out of the mirror
    tmp.plane.set(new Vector3(0, 1, 0), 0.004).applyMatrix4(cam.matrixWorldInverse);
    const c = tmp.clip.set(tmp.plane.normal.x, tmp.plane.normal.y, tmp.plane.normal.z, tmp.plane.constant), e = cam.projectionMatrix.elements;
    tmp.q.set((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    c.multiplyScalar(2 / c.dot(tmp.q));
    e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();

    const prev = gl.getRenderTarget(), a = gl.getClearAlpha(); gl.getClearColor(tmp.col);
    const auto = gl.autoClear;
    k.mesh.visible = false;
    gl.setRenderTarget(rt); gl.setClearColor(0x000000, 0); gl.autoClear = true; gl.clear();
    gl.render(scene, cam);
    gl.setRenderTarget(prev); gl.setClearColor(tmp.col, a); gl.autoClear = auto;
    k.mesh.visible = true;
  }, 0.5);
  return <primitive object={k.mesh} />;
}
