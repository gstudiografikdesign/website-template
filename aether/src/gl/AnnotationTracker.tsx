import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Vector3 } from 'three';
import { film, live, clamp } from '../film/state';
import { ANCHORS } from '../vehicle/vehicle.config';

/** Quiet corners of each shot where the text rests, in viewport shares. The line bridges the way to the anchor. */
/** After these positions the figures stay complete while the note leaves. */
const MID = { power: 0.479, architecture: 0.485, range: 0.52, acceleration: 0.535 } as const;
const REST = { power: [0.05, 0.74], architecture: [0.7, 0.4], range: [0.05, 0.36], acceleration: [0.62, 0.34] } as const;
const REST_TALL = { power: [0.07, 0.24], architecture: [0.07, 0.8], range: [0.07, 0.24], acceleration: [0.07, 0.26] } as const;

/** Projects the 3D anchors to the screen and drives the DOM labels, line length and counters. */
export function AnnotationTracker() {
  const v = useMemo(() => new Vector3(), []);
  useFrame(({ camera, size }) => {
    const set = [['power', film.a1], ['architecture', film.a2], ['range', film.a3], ['acceleration', film.a4]] as const;
    for (const [id, t] of set) {
      const el = document.getElementById(`note-${id}`);
      if (!el) continue;
      if (t <= 0.001 || live.configure > 0) { if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'; continue; }
      const a = ANCHORS[id];
      v.set(a[0], a[1] + film.lift, a[2]).project(camera);
      const x = clamp((v.x * 0.5 + 0.5) * size.width, 14, size.width - 14), y = clamp((0.5 - v.y * 0.5) * size.height, 90, size.height - 90);
      el.dataset.off = Math.abs(v.x) > 1 || Math.abs(v.y) > 1 ? '1' : '0';
      el.style.visibility = v.z < 1 ? 'visible' : 'hidden';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
      el.style.setProperty('--t', t.toFixed(4));
      const r = (size.width / size.height < 0.9 ? REST_TALL : REST)[id], bx = r[0] * size.width - x, by = r[1] * size.height - y;
      const body = el.querySelector<HTMLElement>('.note__body')!, line = el.querySelector<HTMLElement>('.note__line')!;
      body.style.transform = `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px)`;
      // meet the text at the edge that faces the anchor
      const w = body.offsetWidth, ex = bx + (bx + w < 0 ? w + 18 : bx > 0 ? -18 : w * 0.5), ey = by + (bx + w < 0 || bx > 0 ? 0 : (by < 0 ? body.offsetHeight / 2 + 14 : -body.offsetHeight / 2 - 14));
      line.style.width = `${Math.hypot(ex, ey).toFixed(1)}px`;
      line.style.transform = `rotate(${Math.atan2(ey, ex).toFixed(4)}rad) scaleX(${clamp(t * 1.6).toFixed(3)})`;
      const n = el.querySelector<HTMLElement>('[data-count]');
      if (n) {
        const to = Number(n.dataset.count), dec = Number(n.dataset.dec ?? 0), val = to * (1 - Math.pow(1 - clamp(t * 1.15), 3) * (film.p < MID[id] ? 1 : 0));
        const s = val.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec });
        if (n.textContent !== s) n.textContent = s;
      }
    }
  });
  return null;
}
