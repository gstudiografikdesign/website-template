import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Mesh, PlaneGeometry, ShaderMaterial, Vector2 } from 'three';
import noise from '../glsl/noise.glsl?raw';
import sky from '../glsl/sky.glsl?raw';
import type { Assets } from '../assets';
import { MIRROR_LAYER, U } from '../shared';
import { film } from '../../film/state';

const WORLD = 1800, HEIGHT = 330; // keep in sync with tools/textures/build_textures.py

/**
 * Eroded ranges on both sides of an open plain. The grid slides in whole cells while
 * the height lookup moves with the travelled distance, so vertices never swim.
 */
export function Terrain({ assets, segments }: { assets: Assets; segments: [number, number] }) {
  const { mesh, own } = useMemo(() => {
    const [nx, nz] = segments;
    const g = new PlaneGeometry(1, 1, nx, nz); g.rotateX(-Math.PI / 2);
    const own = { uShift: { value: 0 }, uCell: { value: new Vector2(WORLD / nx, WORLD / nz) } };
    const m = new ShaderMaterial({
      uniforms: { ...U, ...own, tH: { value: assets.terrainHeight }, tN: { value: assets.terrainNormal } },
      vertexShader: `uniform sampler2D tH; uniform float uDist, uShift; varying vec3 vW; varying vec2 vT; varying float vH;
        void main(){
          vec3 p = vec3(position.x * ${WORLD}.0 - uShift, 0., sign(position.z) * pow(abs(position.z) * 2., 1.35) * .5 * ${WORLD}.0);
          vT = vec2((p.x + uDist) / ${WORLD}.0, p.z / ${WORLD}.0 + .5);
          vH = textureLod(tH, vT, 0.).r; p.y = vH * ${HEIGHT}.0 - .9 ; vW = p;
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `varying vec3 vW; varying vec2 vT; varying float vH; uniform sampler2D tN; uniform float uFog, uDist;
        ${noise}\n${sky}
        void main(){
          vec3 toP = vW - cameraPosition; float dist = length(toP); vec3 V = toP / dist;
          // the finest rills of the erosion model read as scratches up close, so near slopes use a softer level
          float close = smoothstep(620., 120., dist);
          vec3 a = texture2D(tN, vT, close * 3.2).xyz * 2. - 1., b, c;
          vec2 q = vW.xz + vec2(uDist, 0.); float e1 = .8; float h0 = fbm3(vec3(q.x, vW.y * 1.4, q.y) * .11);
          vec2 drift = vec2(h0 - fbm3(vec3(q.x + e1, vW.y * 1.4, q.y) * .11), h0 - fbm3(vec3(q.x, vW.y * 1.4, q.y + e1) * .11)) * 3.2 * close;
          // walls take their detail from the side, otherwise the planar projection smears down the slope
          float wall = smoothstep(.72, .5, normalize(vec3(a.xy, a.z)).z);
          vec2 sideUv = vec2(vT.x + vT.y * .6, vW.y / 1800.);
          b = mix(texture2D(tN, vT * 7. + .37).xyz, texture2D(tN, sideUv * 9.).xyz, wall) * 2. - 1.;
          c = mix(texture2D(tN, vT * 31.).xyz, texture2D(tN, sideUv * 34.).xyz, wall) * 2. - 1.;
          float near = smoothstep(900., 60., dist);
          vec3 n = normalize(vec3(a.xy + drift + b.xy * mix(.42, .12, close) + c.xy * mix(.30, .08, close) * near, a.z)); vec3 N = vec3(n.x, n.z, n.y);
          float l = max(dot(N, normalize(uSunDir + vec3(0., .16, .12))), 0.);
          float wrap = max(dot(N, uSunDir) * .5 + .5, 0.);
          // silver: pale mineral slopes, darker exposed rock where it gets steep
          float rock = smoothstep(.62, .36, N.y + (vnoise2(vT * 900.) - .5) * .16);
          vec3 alb = mix(vec3(.40, .425, .46), vec3(.10, .11, .125), rock);
          vec3 skyL = vec3(.30, .37, .47) * (.55 + .45 * N.y), sunL = vec3(1.95, 1.38, .98);
          vec3 col = alb * (skyL * (.45 + .55 * wrap) + sunL * l);
          col += alb * pow(max(dot(reflect(V, N), uSunDir), 0.), 12.) * sunL * .22;
          col *= uDawn;
          vec3 fd = normalize(vec3(V.x, max(V.y, .015), V.z)); vec3 air = airColor(fd);
          float f = 1. - exp(-dist * uFog * mix(1.25, .55, smoothstep(0., 190., vW.y)));
          gl_FragColor = vec4(mix(col, air, f), 1.); }`,
    });
    const mesh = new Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = -30; mesh.layers.enable(MIRROR_LAYER);
    return { mesh, own };
  }, [assets, segments]);
  useFrame(() => {
    mesh.visible = film.dawn > 0.01 && film.white < 0.995;
    own.uShift.value = film.dist % own.uCell.value.x;
  });
  return <primitive object={mesh} />;
}
