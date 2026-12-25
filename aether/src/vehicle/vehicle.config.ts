/**
 * Vehicle asset contract. To replace the procedural car with a production GLB,
 * change this file only. See docs/REPLACING-THE-VEHICLE.md.
 */
export const VEHICLE_URL = `${import.meta.env.BASE_URL}models/aether01.glb`;

export type MaterialId =
  | 'paint' | 'carbon' | 'glass' | 'glassDark' | 'black' | 'mesh' | 'rubber' | 'rim' | 'rimDark' | 'alu' | 'titanium' | 'steel' | 'lam'
  | 'copper' | 'energy' | 'cooling' | 'cell' | 'leather' | 'trim' | 'screen' | 'brake' | 'caliper'
  | 'lightHead' | 'lightLens' | 'lightTail' | 'lightAmbient';

/** <group>__<part>__<material>[_L|_R] */
export function parseNode(name: string): { group: string; part: string; material: MaterialId } | null {
  const m = /^([a-z]+)__(.+)__([A-Za-z]+?)(?:_[LR])?$/.exec(name);
  return m ? { group: m[1], part: m[2], material: m[3] as MaterialId } : null;
}

export interface Finish { name: string; color: string; metalness: number; roughness: number; flake: number }
export const PAINTS: Finish[] = [
  { name: 'Liquid Titanium', color: '#8f9396', metalness: 1.0, roughness: 0.27, flake: 0.35 },
  { name: 'Obsidian Black', color: '#07080a', metalness: 0.55, roughness: 0.24, flake: 0.6 },
  { name: 'Ceramic White', color: '#e4e5e3', metalness: 0.0, roughness: 0.32, flake: 0.0 },
  { name: 'Midnight Blue', color: '#16305e', metalness: 0.85, roughness: 0.28, flake: 0.8 },
  { name: 'Champagne Silver', color: '#b3a48f', metalness: 1.0, roughness: 0.3, flake: 0.5 },
];
export const WHEELS: Finish[] = [
  { name: 'Machined Titanium', color: '#a9adb1', metalness: 1, roughness: 0.24, flake: 0 },
  { name: 'Satin Black', color: '#101113', metalness: 0.8, roughness: 0.42, flake: 0 },
  { name: 'Champagne', color: '#a8957a', metalness: 1, roughness: 0.28, flake: 0 },
];

export interface AssemblyRule {
  match: RegExp;
  /** window inside chapter three, 0 to 1 */
  t: [number, number];
  /** start offset in metres (x front, y up, z right). Mirrored for left hand parts when mirror is set */
  from: [number, number, number];
  /** start rotation in radians around the part centre */
  spin?: [number, number, number];
  mirror?: boolean;
}

/** First matching rule wins. The order is the mechanical build order. */
export const ASSEMBLY: AssemblyRule[] = [
  // 1 central chassis
  { match: /^chassis__tub/, t: [0.0, 0.15], from: [0, -5.5, 0], spin: [0, 0.5, 0] },
  { match: /^chassis__hoop/, t: [0.05, 0.19], from: [0, 5, 0] },
  { match: /^chassis__/, t: [0.06, 0.2], from: [0, -5, 0], spin: [0, -0.35, 0] },
  // 2 battery structure, inserted from below
  { match: /^battery__(tray|cooling)/, t: [0.12, 0.27], from: [0, -5, 0] },
  { match: /^battery__cell/, t: [0.14, 0.31], from: [0, -5.5, 0] },
  { match: /^battery__/, t: [0.18, 0.33], from: [0, 4.5, 0] },
  // 3 electric drivetrain
  { match: /^drivetrain__rearL/, t: [0.22, 0.38], from: [-3.2, 1.2, -5], spin: [0, 0, 1.2] },
  { match: /^drivetrain__rearR/, t: [0.24, 0.4], from: [-3.2, 1.2, 5], spin: [0, 0, 1.2] },
  { match: /^drivetrain__frontL/, t: [0.24, 0.4], from: [3.2, 1.2, -5], spin: [0, 0, -1.2] },
  { match: /^drivetrain__frontR/, t: [0.26, 0.42], from: [3.2, 1.2, 5], spin: [0, 0, -1.2] },
  { match: /^drivetrain__cable/, t: [0.34, 0.47], from: [0, 4, 0] },
  { match: /^drivetrain__/, t: [0.29, 0.44], from: [0, 5, 0] },
  // 4 suspension
  { match: /^suspension__front/, t: [0.36, 0.52], from: [1.5, 0.4, 5], mirror: true },
  { match: /^suspension__rear/, t: [0.38, 0.54], from: [-1.5, 0.4, 5], mirror: true },
  { match: /^suspension__antiroll/, t: [0.38, 0.52], from: [0, -5, 0] },
  { match: /^suspension__/, t: [0.36, 0.52], from: [0, 0, 5], mirror: true },
  // 5 wheels travel along the hub axis and turn onto the centre lock
  { match: /^wheel_F/, t: [0.46, 0.62], from: [0, 0, 6], spin: [0, 0, 3.4], mirror: true },
  { match: /^wheel_R/, t: [0.49, 0.65], from: [0, 0, 6], spin: [0, 0, 3.4], mirror: true },
  // 6 interior, lowered through the open cell
  { match: /^interior__(floor|rearWall|console|doorCard)/, t: [0.54, 0.68], from: [0, 4.6, 0] },
  { match: /^interior__seat/, t: [0.58, 0.72], from: [0, 4.6, 0], spin: [0, 0, 0.25] },
  { match: /^interior__/, t: [0.6, 0.74], from: [0.6, 4.6, 0] },
  // 7 glass canopy
  { match: /^canopy__(frame|cover|louvre|spine)/, t: [0.66, 0.8], from: [-1.4, 4.6, 0], spin: [0, 0, 0.18] },
  { match: /^canopy__/, t: [0.69, 0.83], from: [0, 4.8, 0], spin: [0, 0, -0.12] },
  // 8 exterior panels, each along its own outward direction
  { match: /^body__(floor|diffuser|splitter|sill|skirt)/, t: [0.68, 0.82], from: [0, -4.6, 0] },
  { match: /^body__(inner|liner)/, t: [0.7, 0.82], from: [0, 0, 5], mirror: true },
  { match: /^body__quarter/, t: [0.74, 0.88], from: [-1.6, 0.6, 5.5], spin: [0, 0.35, 0], mirror: true },
  { match: /^body__fender/, t: [0.77, 0.91], from: [1.6, 0.6, 5.5], spin: [0, -0.35, 0], mirror: true },
  { match: /^body__door/, t: [0.8, 0.94], from: [0, 1.2, 5.5], spin: [0.5, 0, 0], mirror: true },
  { match: /^body__(hood)/, t: [0.79, 0.93], from: [2, 4.2, 0], spin: [0, 0, -0.45] },
  { match: /^body__(deck)/, t: [0.78, 0.92], from: [-2, 4.2, 0], spin: [0, 0, 0.45] },
  { match: /^body__(tail|rear)/, t: [0.8, 0.94], from: [-6, 0, 0] },
  { match: /^body__(nose|chin|curtain|winglet)/, t: [0.82, 0.95], from: [6, 0, 0] },
  { match: /^body__(pod|vane)/, t: [0.84, 0.96], from: [0, 0.6, 4.5], mirror: true },
  { match: /^body__/, t: [0.7, 0.84], from: [0, 4.5, 0] },
  // 9 lighting elements
  { match: /^lights__tail/, t: [0.88, 0.985], from: [-4.5, 0, 0] },
  { match: /^lights__/, t: [0.89, 1], from: [4.5, 0, 0] },
];

/** Cell pack, instanced from the single node battery__cell__cell. three.js axes. */
export const CELLS = { node: 'battery__cell__cell', x: [-0.635, 0.815], z: [-0.545, 0.545], y: 0.163, pitch: 0.05 };
/** Rolling radius per axle, wheel nodes and the group names that move with the sprung mass. */
export const WHEEL_NODES = { wheel_FL: { r: 0.345, side: -1 }, wheel_FR: { r: 0.345, side: 1 }, wheel_RL: { r: 0.365, side: -1 }, wheel_RR: { r: 0.365, side: 1 } } as const;
export const ROTORS: { match: RegExp; ratio: number }[] = [{ match: /Rotor__steel$/, ratio: 1 }];
export const UNSPRUNG = ['wheels', 'suspension'];
/** Hidden while the body is closed, which saves most of the triangles from chapter five on. */
export const INTERNALS = ['battery', 'drivetrain'];
/** Anchors for the annotations, in vehicle space. */
export const ANCHORS = {
  power: [-1.02, 0.39, 0.31], architecture: [-0.86, 0.36, 0.3], range: [0.12, 0.26, -0.18], acceleration: [1.36, 0.42, 0.2],
} as const satisfies Record<string, readonly [number, number, number]>;
export const TYRE_CONTACTS: [number, number][] = [[1.38, -0.85], [1.38, 0.85], [-1.38, -0.84], [-1.38, 0.84]];
