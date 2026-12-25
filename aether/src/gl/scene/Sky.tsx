import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BackSide, Mesh, ShaderMaterial, SphereGeometry } from 'three';
import noise from '../glsl/noise.glsl?raw';
import sky from '../glsl/sky.glsl?raw';
import { skyUniforms } from '../shared';

/** Backdrop. Follows the camera so it never needs a far plane beyond the terrain. */
export function Sky() {
  const mesh = useMemo(() => {
    const m = new Mesh(new SphereGeometry(1900, 64, 40), new ShaderMaterial({
      side: BackSide, depthWrite: false, depthTest: false, uniforms: skyUniforms,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); }',
      fragmentShader: `varying vec3 vD;\n${noise}\n${sky}\nvoid main(){ vec3 d = normalize(vD); if (d.y < 0. && uDawn > 0.) d.y *= .2; gl_FragColor = vec4(skyColor(normalize(d)), 1.); }`,
    }));
    m.frustumCulled = false; m.renderOrder = -100;
    return m;
  }, []);
  useFrame(() => void 0);
  return <primitive object={mesh} />;
}
