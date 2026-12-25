import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { NoToneMapping, type WebGLRenderer } from 'three';
import { loadAssets, type Assets } from './assets';
import { buildEnvironments } from './environment';
import { Conductor } from './Conductor';
import { PostFX } from './PostFX';
import { Sky } from './scene/Sky';
import { Stars } from './scene/Stars';
import { Fragment } from './scene/Fragment';
import { Vortex } from './scene/Vortex';
import { Vehicle } from './scene/Vehicle';
import { Ground } from './scene/Ground';
import { Terrain } from './scene/Terrain';
import { Headlines } from './scene/Type3D';
import { Beams, Hall, Mist } from './scene/Atmosphere';
import { AnnotationTracker } from './AnnotationTracker';
import { QUALITY, type Quality } from '../lib/quality';
import { getState, setState, useStore, type Tier } from '../lib/store';
import { live } from '../film/state';

/** Frame rate meter for measuring on real hardware, loaded only with ?stats. */
const Meter = new URLSearchParams(location.search).has('stats') ? lazy(() => import('@react-three/drei/core/Stats').then((m) => ({ default: m.Stats }))) : null;

const ORDER: Tier[] = ['high', 'medium', 'low'];

/** Measures real frame times: first the pixel ratio moves, then the quality tier. */
function Governor({ quality }: { quality: Quality }) {
  const setDpr = useThree((s) => s.setDpr);
  const s = useRef({ t: 0, n: 0, k: 1, bad: 0, good: 0, warm: 0 });
  const locked = useMemo(() => new URLSearchParams(location.search).has('quality'), []);
  useEffect(() => { setDpr(Math.min(devicePixelRatio, quality.dpr) * s.current.k); }, [quality, setDpr]);
  useFrame((_, dt) => {
    const g = s.current;
    if (dt > 0.4 || document.hidden) { g.t = g.n = 0; return; }
    g.t += dt; g.n++;
    if (g.t < 0.8) return;
    const fps = g.n / g.t; g.t = g.n = 0; live.fps = fps;
    if (locked || !getState().started || g.warm++ < 2) return;
    const apply = () => setDpr(Math.max(0.55, Math.min(devicePixelRatio, quality.dpr) * g.k));
    if (fps < 40) { g.bad++; g.good = 0; } else if (fps > 56) { g.good++; g.bad = 0; } else { g.bad = Math.max(0, g.bad - 1); g.good = 0; }
    if (g.bad >= 2) {
      g.bad = 0;
      if (g.k > 0.72) { g.k = Math.max(0.7, g.k * 0.84); apply(); }
      else { const i = ORDER.indexOf(getState().tier); if (i < 2) { g.k = 1; g.warm = 0; setState({ tier: ORDER[i + 1] }); } }
    } else if (g.good >= 6 && g.k < 1) { g.good = 0; g.k = Math.min(1, g.k * 1.08); apply(); }
  });
  return null;
}

/** Compile every program behind the loader so no chapter stutters on first sight. */
function Warmup({ onReady }: { onReady: () => void }) {
  const { gl, scene, camera } = useThree();
  useEffect(() => {
    let off = false;
    const done = () => { if (!off) requestAnimationFrame(() => requestAnimationFrame(onReady)); };
    gl.compileAsync(scene, camera).then(done, done);
    return () => { off = true; };
  }, [gl, scene, camera, onReady]);
  return null;
}

function World({ assets, reduced }: { assets: Assets; reduced: boolean }) {
  const gl = useThree((s) => s.gl);
  const tier = useStore((s) => s.tier);
  const q = QUALITY[tier];
  const env = useMemo(() => buildEnvironments(gl), [gl]);
  useEffect(() => () => env.dispose(), [env]);
  return (
    <>
      <Conductor environments={env.textures} reduced={reduced} />
      <Sky />
      <Stars count={q.particles} />
      <Fragment assets={assets} />
      <Vortex assets={assets} instances={q.instances} particles={q.particles} />
      <Vehicle assets={assets} quality={q} />
      <Terrain assets={assets} segments={q.terrain} />
      <Ground scale={q.reflection} />
      <Hall />
      <Beams />
      <Mist amount={q.mist} />
      <Headlines atlas={q.text} />
      <AnnotationTracker />
      <PostFX key={tier} quality={q} reduced={reduced} />
      <Governor quality={q} />
      <Warmup onReady={ready} />
      {Meter && <Suspense fallback={null}><Meter /></Suspense>}
    </>
  );
}
const ready = () => setState({ progress: 1, ready: true });

function Loader({ reduced }: { reduced: boolean }) {
  const gl = useThree((s) => s.gl);
  const [assets, setAssets] = useState<Assets | null>(null);
  useEffect(() => {
    let off = false;
    // the last four percent belong to shader compilation
    Promise.all([loadAssets(gl, (p) => !off && setState({ progress: p * 0.96 })), document.fonts.load('100px "Aether Display"')])
      .then(([a]) => { if (!off) setAssets(a); })
      .catch((e) => { console.error(e); if (!off) setState({ unsupported: true }); });
    return () => { off = true; };
  }, [gl]);
  return assets ? <World assets={assets} reduced={reduced} /> : null;
}

export default function Stage({ reduced }: { reduced: boolean }) {
  const [epoch, setEpoch] = useState(0);
  const onCreated = ({ gl }: { gl: WebGLRenderer }) => {
    const el = gl.domElement;
    el.addEventListener('webglcontextlost', (e) => { e.preventDefault(); if (el.isConnected) setState({ lost: true }); });
    // a remount rebuilds every GPU resource, including baked environments and render targets
    el.addEventListener('webglcontextrestored', () => { setState({ lost: false, ready: false }); setEpoch((n) => n + 1); });
  };
  return (
    <div className="stage" aria-hidden="true">
      <Canvas key={epoch} flat dpr={1} camera={{ fov: 27, near: 0.03, far: 4200, position: [0, 0, 70] }} onCreated={onCreated}
        gl={{ antialias: false, alpha: false, stencil: false, powerPreference: 'high-performance', toneMapping: NoToneMapping }}>
        <color attach="background" args={['#000000']} />
        <Loader reduced={reduced} />
      </Canvas>
    </div>
  );
}
