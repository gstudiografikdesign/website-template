import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { IcosahedronGeometry, Mesh, MeshPhysicalMaterial, ShaderChunk, Vector3, BufferAttribute } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import noise from '../glsl/noise.glsl?raw';
import type { Assets } from '../assets';
import { U } from '../shared';
import { film } from '../../film/state';
import { AXIS, AXIS_Y } from '../../film/camera';

/**
 * An irregular shard: the intersection of random half spaces with softened edges,
 * then a few conchoidal chips. Built once on the CPU.
 */
function shard() {
  let s = 41;
  const r = () => ((s = (s * 48271) % 2147483647) / 2147483647);
  const planes = Array.from({ length: 15 }, () => {
    const u = r() * 2 - 1, t = r() * 6.2832, k = Math.sqrt(1 - u * u);
    return { n: new Vector3(k * Math.cos(t), u, k * Math.sin(t)), d: 0.46 + r() * 0.34 };
  });
  for (const [x, y, z] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) planes.push({ n: new Vector3(x + 0.2, y - 0.15, z + 0.1).normalize(), d: 0.82 });
  const chips = Array.from({ length: 8 }, () => ({ c: new Vector3(r() - 0.5, r() - 0.5, r() - 0.5).normalize().multiplyScalar(0.92 + r() * 0.16), r: 0.2 + r() * 0.2 }));
  const g = mergeVertices(new IcosahedronGeometry(1, 84).deleteAttribute('uv').deleteAttribute('normal'));
  const p = g.getAttribute('position') as BufferAttribute;
  const v = new Vector3(), uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let sum = 0;
    const k = 120;
    for (const q of planes) { const c = v.dot(q.n); if (c > 0.05) sum += Math.exp(-k * (q.d / c)); }
    let rad = Math.min(1.3, -Math.log(sum + 1e-280) / k);
    for (const c of chips) { const d = v.clone().multiplyScalar(rad).distanceTo(c.c); if (d < c.r) rad -= (c.r - d) * 0.55; }
    v.multiplyScalar(rad);
    uv[i * 2] = v.x * 0.62; uv[i * 2 + 1] = v.y * 0.62 + v.z * 0.43;
    p.setXYZ(i, v.x * 0.92, v.y * 0.52, v.z * 0.56);
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2)); // only feeds the tangent frame of the anisotropic highlight
  g.computeVertexNormals();
  return g;
}

export function Fragment({ assets }: { assets: Assets }) {
  const { mesh, own } = useMemo(() => {
    const own = { uDissolve: { value: 0 }, tBrush: { value: assets.brushed } };
    const m = new MeshPhysicalMaterial({ color: '#a9adb0', metalness: 1, roughness: 0.34, anisotropy: 0.82, anisotropyRotation: Math.PI / 2 });
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, own, { uEnvA: U.uEnvA, uTime: U.uTime });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vL, vFn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvL = position; vFn = normal;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec3 vL, vFn; uniform float uDissolve; uniform sampler2D tBrush; ${noise}`)
        .replace('#include <envmap_physical_pars_fragment>', `uniform samplerCube uEnvA;\n${ShaderChunk.envmap_physical_pars_fragment.replaceAll('textureLod( envMap,', 'textureLod( uEnvA,')}`)
        .replace('#include <clipping_planes_fragment>', `
          // each facet is ground flat on its own, so every plane carries straight parallel lines
          vec3 fw = abs(vFn); vec2 vB = fw.x > max(fw.y, fw.z) ? vL.zy : fw.y > fw.z ? vec2(vL.x * .82 + vL.z * .57, vL.z * .82 - vL.x * .57) : vec2(vL.x * .94 - vL.y * .34, vL.y * .94 + vL.x * .34);
          vec3 br = texture2D(tBrush, vB * vec2(1.1, 1.1)).rgb, br2 = texture2D(tBrush, vB * vec2(.35, 5.)).rgb;
          // the brushed lines themselves open and let the next chapter through
          float th = br.r * .55 + br2.g * .45; if (uDissolve > 0. && th < uDissolve * 1.08) discard;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(.16 + br.r * .26 + br2.b * .10, .08, .7);')
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= .72 + .34 * br2.b; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42,.43,.45), smoothstep(.93, 1., br.g) * .5);')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + vec3(0., (br.g - .5) * .055, (br2.r - .5) * .04) + (vnoise3(vL * 9.) - .5) * .05);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vec3(.45,.75,1.) * smoothstep(.055, 0., th - uDissolve * 1.08) * step(.001, uDissolve) * 1.4;');
    };
    const mesh = new Mesh(shard(), m);
    mesh.frustumCulled = false;
    return { mesh, own };
  }, [assets]);

  useFrame(({ clock }) => {
    mesh.visible = film.fragOn > 0.5;
    if (!mesh.visible) return;
    const d = film.fragD, t = clock.elapsedTime;
    mesh.position.set(AXIS[0] * d, AXIS_Y + Math.sin(t * 0.32) * 0.018, AXIS[2] * d);
    // free tumbling: slow precession around the main axis of inertia
    mesh.rotation.set(0.35 + Math.sin(t * 0.11) * 0.12 + film.fragSpin * 0.6, 0.5 + t * 0.045 + film.fragSpin * 1.3, 0.28 + Math.cos(t * 0.09) * 0.08);
    own.uDissolve.value = film.fragDissolve;
  });
  return <primitive object={mesh} />;
}
