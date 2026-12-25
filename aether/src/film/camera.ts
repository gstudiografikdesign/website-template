import { Quaternion, Vector3, Matrix4, MathUtils } from 'three';
import { clamp, LIFT } from './state';

type V3 = [number, number, number];
interface Key {
  p: number;
  pos: V3;
  at: V3;
  /** full frame lens equivalent in millimetres */
  mm: number;
  /** camera roll in degrees */
  roll?: number;
  /** come to rest here instead of flying through */
  hold?: boolean;
  /** width in metres that has to stay visible, 'car' derives it from the view angle */
  fit?: number | 'car';
  /** portrait composition */
  m?: Partial<Pick<Key, 'pos' | 'at' | 'mm' | 'fit'>>;
}

// The first two chapters fly along one straight axis that ends at the vehicle.
const AZ0 = MathUtils.degToRad(195);
export const AXIS: V3 = [Math.cos(AZ0), 0, Math.sin(AZ0)];
export const AXIS_Y = 1.05;
const SIDE: V3 = [-Math.sin(AZ0), 0, Math.cos(AZ0)];
const along = (d: number, side = 0, up = 0): V3 => [AXIS[0] * d + SIDE[0] * side, AXIS_Y + up, AXIS[2] * d + SIDE[2] * side];
/** Orbit helper around the floating vehicle. */
const orbit = (deg: number, r: number, h: number): V3 => {
  const a = MathUtils.degToRad(deg);
  return [Math.cos(a) * r, h + LIFT, Math.sin(a) * r];
};
const car = (x: number, y: number, z: number): V3 => [x, y + LIFT, z];

const KEYS: Key[] = [
  // 01 the beginning
  { p: 0.0, pos: along(67.4, 0.5, 0.12), at: along(60, 1.72, 0.66), mm: 50, hold: true, m: { pos: along(69.6, 0.3, 0.1), at: along(60, 0, 0.95) } },
  { p: 0.055, pos: along(65.9, 0.25, 0.04), at: along(60, 1.35, 0.5), mm: 46, m: { pos: along(67.4, 0.2, 0.05), at: along(60, 0, 0.75) } },
  { p: 0.108, pos: along(65.2, 0, 0), at: along(58, 0, 0), mm: 35 },
  // 02 the origin
  { p: 0.13, pos: along(62.5, 0.2, 0.05), at: along(50, 0, 0), mm: 26, roll: 2 },
  { p: 0.165, pos: along(46, -0.7, 0.3), at: along(30, 0.2, 0.0), mm: 24, roll: -3 },
  { p: 0.2, pos: along(30, 0.7, -0.1), at: along(8, 0, -0.05), mm: 24, roll: 2 },
  { p: 0.235, pos: along(13.5, 0.2, 0.15), at: [0, 1.05, 0], mm: 28 },
  // 03 the creation, one continuous 160 degree orbit from 195 to 35
  { p: 0.258, pos: orbit(192, 9.0, 0.95), at: car(0, 0.5, 0), mm: 35, fit: 'car' },
  { p: 0.285, pos: orbit(162, 8.1, 1.25), at: car(-0.1, 0.45, 0), mm: 36, fit: 'car' },
  { p: 0.312, pos: orbit(131, 7.6, 1.3), at: car(-0.1, 0.45, 0), mm: 37, fit: 'car' },
  { p: 0.339, pos: orbit(100, 7.5, 1.0), at: car(0, 0.5, 0), mm: 38, fit: 'car' },
  { p: 0.366, pos: orbit(68, 7.6, 0.65), at: car(0, 0.85, 0), mm: 41, fit: 'car' },
  { p: 0.394, pos: orbit(38, 8.0, 0.55), at: car(0, 1.05, 0), mm: 45, fit: 'car', m: { at: car(0, 1.3, 0) } },
  { p: 0.406, pos: orbit(35, 7.9, 0.6), at: car(0, 1.0, 0), mm: 46, fit: 'car', m: { at: car(0, 1.25, 0) } },
  // 04 the heart
  { p: 0.436, pos: car(0.6, 0.95, 5.0), at: car(0, 0.5, 0.2), mm: 40, fit: 'car' },
  { p: 0.458, pos: car(-0.35, 0.78, 2.5), at: car(-0.86, 0.46, 0.3), mm: 50, fit: 1.4 },
  { p: 0.474, pos: car(-0.52, 0.62, 1.3), at: car(-0.9, 0.42, 0.3), mm: 70, m: { at: car(-1.0, 0.44, 0.3), mm: 58 } },
  { p: 0.487, pos: car(-0.68, 0.56, 1.0), at: car(-0.98, 0.42, 0.3), mm: 85 },
  { p: 0.5, pos: car(-0.6, 0.98, 1.05), at: car(-0.7, 0.4, 0.05), mm: 50 },
  { p: 0.516, pos: car(-0.62, 0.86, 0.62), at: car(0.35, 0.2, -0.12), mm: 32 },
  { p: 0.532, pos: car(0.28, 0.6, 0.12), at: car(1.35, 0.32, 0), mm: 27 },
  { p: 0.545, pos: car(1.15, 0.66, 0), at: car(2.4, 0.4, 0), mm: 26 },
  { p: 0.556, pos: car(2.5, 0.42, 0), at: car(4.2, 0.4, 0), mm: 28 },
  // turn around in complete darkness
  { p: 0.565, pos: car(6.2, 0.5, 0.0), at: car(6.8, 0.45, -3.0), mm: 32 },
  // 05 the awakening
  { p: 0.576, pos: [8.6, 0.9, 0.0], at: [0, 1.1, 0], mm: 40, fit: 2.6, hold: true, m: { fit: 3.1 } },
  { p: 0.625, pos: [8.2, 0.72, 0.0], at: [0, 1.1, 0], mm: 38, fit: 2.6, m: { fit: 3.1 } },
  { p: 0.68, pos: [7.4, 0.42, 0.25], at: [0, 1.22, 0], mm: 32, fit: 2.7, m: { at: [0, 1.6, 0], fit: 3.3 } },
  { p: 0.702, pos: [6.9, 0.32, 0.75], at: [0, 1.05, 0], mm: 32, fit: 2.7, m: { at: [0, 1.4, -0.1], fit: 3.7 } },
  // 06 beyond gravity
  { p: 0.722, pos: [5.4, 0.26, 2.3], at: [0.2, 0.62, 0], mm: 32, fit: 3.0, m: { fit: 4.6 } },
  { p: 0.742, pos: [2.15, 0.34, 2.75], at: [1.25, 0.42, 0.9], mm: 62 },
  { p: 0.762, pos: [0.2, 0.72, 7.6], at: [0, 0.72, 0], mm: 35, fit: 'car' },
  { p: 0.782, pos: [-3.7, 1.25, 3.3], at: [-1.5, 0.62, 0], mm: 40, fit: 2.4 },
  { p: 0.803, pos: [-2.4, 8.6, 3.0], at: [0.4, 0.1, -0.3], mm: 35, fit: 4.8 },
  { p: 0.828, pos: [-3.2, 1.25, 12.5], at: [1.2, 2.5, -10], mm: 24, fit: 7, m: { at: [2.6, 3.4, -10], fit: 7.6 } },
  { p: 0.852, pos: [6.8, 1.0, 8.6], at: [0.4, 0.85, 0], mm: 32, fit: 'car' },
  // 07 the arrival
  { p: 0.885, pos: [7.4, 1.15, 5.2], at: [0, 0.75, 0], mm: 45, fit: 'car' },
  { p: 0.94, pos: [7.0, 1.25, 4.9], at: [0, 0.92, 0], mm: 45, hold: true, fit: 'car', m: { at: [0, 0.8, 0] } },
  { p: 1.0, pos: [6.75, 1.2, 4.95], at: [0, 0.92, 0], mm: 45, hold: true, fit: 'car', m: { at: [0, 0.8, 0] } },
];

const SENSOR = 24; // vertical full frame millimetres
export const fovOf = (mm: number) => MathUtils.radToDeg(2 * Math.atan(SENSOR / 2 / mm));

/** Non uniform Catmull Rom (cubic Hermite with finite difference tangents). C1 in scroll space. */
function spline(get: (k: Key) => number, i: number, t: number) {
  const k0 = KEYS[Math.max(i - 1, 0)], k1 = KEYS[i], k2 = KEYS[Math.min(i + 1, KEYS.length - 1)], k3 = KEYS[Math.min(i + 2, KEYS.length - 1)];
  const a = get(k1), b = get(k2);
  const h = k2.p - k1.p || 1;
  const tan = (l: Key, m: Key, r: Key) => {
    if (m.hold || l === m || r === m) return 0;
    const hl = m.p - l.p, hr = r.p - m.p;
    const dl = (get(m) - get(l)) / hl, dr = (get(r) - get(m)) / hr;
    return (dl * hr + dr * hl) / (hl + hr);
  };
  const m1 = tan(k0, k1, k2) * h, m2 = tan(k1, k2, k3) * h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * a + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * b + (t3 - t2) * m2;
}

export interface Shot { pos: Vector3; at: Vector3; quat: Quaternion; fov: number; focus: number }
export const makeShot = (): Shot => ({ pos: new Vector3(), at: new Vector3(), quat: new Quaternion(), fov: 30, focus: 5 });

const UP = new Vector3(0, 1, 0), M = new Matrix4(), Z = new Vector3(0, 0, 1), QR = new Quaternion(), D = new Vector3();

/** Distance needed so that `width` metres fit the horizontal field of view. */
export const fitDistance = (width: number, fov: number, aspect: number) => width / 2 / (Math.tan(MathUtils.degToRad(fov) / 2) * aspect);
export const carWidth = (dx: number, dz: number) => { const l = Math.hypot(dx, dz) || 1; return 1.1 * (Math.abs(dz / l) * 4.65 + Math.abs(dx / l) * 2.75); };

export function sampleCamera(p: number, aspect: number, out: Shot): Shot {
  p = clamp(p);
  let i = 0;
  while (i < KEYS.length - 2 && KEYS[i + 1].p <= p) i++;
  const t = clamp((p - KEYS[i].p) / (KEYS[i + 1].p - KEYS[i].p));
  const w = clamp((1.15 - aspect) / 0.45); // 0 landscape, 1 portrait
  const g = <K extends 'pos' | 'at'>(f: K, a: number) => (k: Key) => k[f][a] + ((k.m?.[f]?.[a] ?? k[f][a]) - k[f][a]) * w;
  const mm = (k: Key) => k.mm + ((k.m?.mm ?? k.mm) - k.mm) * w;
  out.pos.set(spline(g('pos', 0), i, t), spline(g('pos', 1), i, t), spline(g('pos', 2), i, t));
  out.at.set(spline(g('at', 0), i, t), spline(g('at', 1), i, t), spline(g('at', 2), i, t));
  out.fov = fovOf(spline(mm, i, t));

  // Pull back along the view line until the subject fits, so nothing is cropped on narrow screens.
  D.subVectors(out.pos, out.at);
  const len = D.length();
  const need = (k: Key) => { const f = k.m?.fit ?? k.fit; return !f ? len : fitDistance(f === 'car' ? carWidth(D.x, D.z) : f, out.fov, aspect); };
  const s = t * t * (3 - 2 * t);
  const want = Math.max(len, need(KEYS[i])) * (1 - s) + Math.max(len, need(KEYS[i + 1])) * s;
  if (want > len) out.pos.addScaledVector(D, want / len - 1);
  if (out.pos.y < 0.22 && p > 0.56) out.pos.y = 0.22;

  M.lookAt(out.pos, out.at, UP);
  out.quat.setFromRotationMatrix(M);
  const roll = spline((k) => k.roll ?? 0, i, t);
  if (roll) out.quat.multiply(QR.setFromAxisAngle(Z, MathUtils.degToRad(roll)));
  out.focus = Math.max(want, len);
  return out;
}
