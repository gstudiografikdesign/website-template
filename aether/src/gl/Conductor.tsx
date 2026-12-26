import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { DirectionalLight, Matrix4, PerspectiveCamera, PointLight, Quaternion, Vector3, type Texture } from 'three';
import { clamp, damp, film, lerp, live, smooth } from '../film/state';
import { chapterAt } from '../film/chapters';
import { carWidth, fitDistance, fovOf, makeShot, sampleCamera } from '../film/camera';
import { TRAVEL } from '../film/timeline';
import { getState, setState } from '../lib/store';
import { MIRROR_LAYER, U } from './shared';

const UP = new Vector3(0, 1, 0), M = new Matrix4(), A = new Vector3(), B = new Vector3(), Q = new Quaternion(), RIGHT = new Vector3(), OFF = new Vector3(), Y2 = new Vector3();

/** Turns the film record into camera, light and uniform state, once per frame, before anything else runs. */
export function Conductor({ environments, reduced }: { environments: Texture[]; reduced: boolean }) {
  const { scene, camera, gl } = useThree();
  const shot = useMemo(makeShot, []);
  const sun = useMemo(() => { const l = new DirectionalLight('#ffd9b4', 0); l.layers.enable(MIRROR_LAYER); return l; }, []);
  const macro = useMemo(() => new PointLight('#eaf4ff', 0, 6, 2), []);
  const kick = useMemo(() => new PointLight('#ffd2a8', 0, 4, 2), []);
  const par = useRef({ x: 0, y: 0 });

  useEffect(() => {
    scene.environment = environments[0];
    scene.add(sun, sun.target, macro, kick);
    return () => { scene.environment = null; scene.remove(sun, sun.target, macro, kick); };
  }, [scene, environments, sun, macro, kick]);

  useFrame(({ clock, size }, rawDt) => {
    const dt = Math.min(rawDt, 0.05), cam = camera as PerspectiveCamera, p = film.p;
    const aspect = size.width / size.height;

    // ── shared uniforms ──
    U.uTime.value = clock.elapsedTime;
    gl.getDrawingBufferSize(U.uRes.value);
    U.uEclipse.value = film.eclipse; U.uMoon.value = film.moon; U.uDawn.value = film.dawn; U.uWhite.value = film.white;
    U.uFog.value = film.fog; U.uDist.value = film.dist; U.uSpeed.value = film.speed; U.uGround.value = film.ground; U.uRipple.value = film.ripple; U.uLift.value = film.lift;
    live.lights = damp(live.lights, live.tLights, 5, dt);
    U.uHead.value = film.head * live.lights; U.uBeam.value = film.beam * live.lights; U.uTail.value = film.tail * lerp(0.25, 1, live.lights);
    U.uPlatform.value = film.platform > 0.5 ? TRAVEL - film.dist : 1e4;
    U.uVeil.value = film.veil; U.uCut.value = film.cut; U.uTubCut.value = film.tubCut; U.uPulse.value = film.pulse;
    U.uEnergyT.value = clock.elapsedTime * (reduced ? 0 : 0.32) + p * 26;
    const e = clamp(film.envMix, 0, 2);
    U.uEnvA.value = environments[e < 1 ? 0 : 1]; U.uEnvB.value = environments[e < 1 ? 1 : 2]; U.uEnvMix.value = e < 1 ? e : e - 1;
    scene.environmentIntensity = film.env;
    scene.environmentRotation.y = film.envRot;

    // ── lights ──
    sun.position.copy(U.uSunDir.value).multiplyScalar(30); sun.position.y += 5; sun.intensity = film.sun * 3.4;
    macro.intensity = film.macro * 5.5; kick.intensity = film.macro * 2.6;

    // ── film camera ──
    sampleCamera(p, aspect, shot);
    let fov = shot.fov, focus = shot.focus;
    A.copy(shot.pos); Q.copy(shot.quat);

    // ── configurator orbit ──
    const c = live.configure;
    if (c > 0.0001 || p > 0.985) {
      live.yaw = damp(live.yaw, live.tYaw, 7, dt); live.pitch = damp(live.pitch, live.tPitch, 7, dt); live.dist = damp(live.dist, live.tDist, 6, dt);
      live.inYaw = damp(live.inYaw, live.tInYaw, 7, dt); live.inPitch = damp(live.inPitch, live.tInPitch, 7, dt);
      const k = smooth(0, 1, c), inside = live.interior;
      const of = fovOf(45);
      const cp = Math.cos(live.pitch), dx = Math.cos(live.yaw) * cp, dz = Math.sin(live.yaw) * cp;
      const fit = Math.max(live.dist, fitDistance(carWidth(dx, dz), of, aspect) * (live.dist / 7.2));
      B.set(dx * fit, 0.62 + Math.sin(live.pitch) * fit, dz * fit);
      const low = aspect < 0.9 ? 0.35 : 0.42;
      Y2.set(0, low, 0);
      M.lookAt(B, Y2, UP);
      const qo = new Quaternion().setFromRotationMatrix(M);
      A.lerp(B, k); Q.slerp(qo, k); fov = lerp(fov, of, k);
      if (inside > 0.0001) {
        const i = inside; // already eased by the tween
        B.set(-0.33, 0.865, -0.13);
        // rise over the body and drop in through the glass roof, a straight line would cut through the door
        A.x = lerp(A.x, B.x, i); A.z = lerp(A.z, B.z, i);
        A.y = lerp(A.y, B.y, i ** 3) + Math.sin(Math.PI * i) * 0.95;
        // yaw and pitch travel separately: the car stays in view while rising, the turn never flips its direction
        const s = smooth(0.3, 1, i), from = live.yaw + Math.PI, turn = live.inYaw - from;
        const yaw = from + (turn - Math.round(turn / (Math.PI * 2)) * Math.PI * 2) * s;
        const down = Math.max(-0.95, Math.atan2(low - A.y, Math.max(0.4, Math.hypot(A.x, A.z)))), tilt = lerp(down, live.inPitch, smooth(0.62, 1, i));
        Y2.set(Math.cos(yaw) * Math.cos(tilt), Math.sin(tilt), Math.sin(yaw) * Math.cos(tilt)).add(A);
        M.lookAt(A, Y2, UP); Q.slerp(qo.setFromRotationMatrix(M), smooth(0, 0.12, i)); fov = lerp(fov, aspect < 0.9 ? 68 : 52, i);
      }
      focus = lerp(focus, A.length(), k);
    }

    // ── pointer parallax, scaled with distance so macro shots stay calm ──
    if (!reduced) {
      par.current.x = damp(par.current.x, live.px, 3, dt); par.current.y = damp(par.current.y, live.py, 3, dt);
      const s = Math.min(focus, 12) * 0.011 * (1 - live.configure * 0.8);
      RIGHT.set(1, 0, 0).applyQuaternion(Q); OFF.copy(RIGHT).multiplyScalar(par.current.x * s);
      OFF.y -= par.current.y * s * 0.6;
      A.add(OFF);
      Q.multiply(new Quaternion().setFromAxisAngle(UP, par.current.x * 0.006));
    }
    cam.position.copy(A); cam.quaternion.copy(Q);
    const near = p > 0.42 && p < 0.57 || live.interior > 0.01 || p < 0.13 ? 0.03 : 0.12;
    if (Math.abs(cam.fov - fov) > 1e-4 || cam.near !== near || cam.aspect !== aspect) { cam.fov = fov; cam.near = near; cam.far = 4200; cam.aspect = aspect; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    live.camera = [A.x + film.dist, A.y, A.z];
    macro.position.copy(A).addScaledVector(RIGHT.set(-0.25, 0.42, 0.1).applyQuaternion(Q), 1);
    kick.position.set(-1.5, film.lift + 0.75, -0.1);
    U_focus.value = focus;

    // ── interface state ──
    const ch = chapterAt(p);
    const st = getState();
    if (st.chapter !== ch) setState({ chapter: ch });
    const end = p > 0.985;
    if (st.atEnd !== end) setState({ atEnd: end });
  }, -1);
  return null;
}
export const U_focus = { value: 5 };
