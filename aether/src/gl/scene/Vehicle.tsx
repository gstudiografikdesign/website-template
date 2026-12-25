import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Box3, BufferAttribute, Euler, Group, InstancedMesh, Matrix4, Mesh, Object3D, Quaternion, Vector3 } from 'three';
import type { Assets } from '../assets';
import { MIRROR_LAYER } from '../shared';
import { film, clamp } from '../../film/state';
import { ASSEMBLY, CELLS, INTERNALS, UNSPRUNG, WHEEL_NODES, parseNode, type AssemblyRule } from '../../vehicle/vehicle.config';
import { createMaterials, paintBlend, wheelBlend, type Cut } from '../../vehicle/materials';
import type { Quality } from '../../lib/quality';

interface Piece { node: Object3D; base: Matrix4; centre: Vector3; rule?: AssemblyRule; sign: number; group: string }
interface Spin { node: Object3D; base: Matrix4; centre: Vector3; ratio: number }

const T = new Matrix4(), R = new Matrix4(), C = new Matrix4(), Ci = new Matrix4(), Q = new Quaternion(), E = new Euler();
/** Fast approach, long precise settle: reads as a machine placing a part. */
const settle = (t: number) => 1 - Math.pow(1 - t, 3.4);

export function Vehicle({ assets, quality }: { assets: Assets; quality: Quality }) {
  const rig = useMemo(() => {
    const mats = createMaterials(assets);
    const root = assets.vehicle.getObjectByName('AETHER_01') ?? assets.vehicle;
    const sprung = new Group(), unsprung = new Group(), top = new Group();
    top.add(sprung, unsprung);
    const pieces: Piece[] = [], rotors: Spin[] = [], wheels: { node: Group; r: number; side: number }[] = [], internals: Object3D[] = [];
    const box = new Box3();

    const cutOf = (g: string, part: string): Cut => (['body', 'canopy', 'interior', 'lights'].includes(g) ? 'skin' : g === 'chassis' && /tub|hoop/.test(part) ? 'tub' : 'none');
    const dress = (o: Object3D) => {
      o.traverse((m) => {
        if (!(m instanceof Mesh)) return;
        const id = parseNode(m.name) ?? parseNode(m.parent?.name ?? '');
        if (!id) return;
        const g = m.geometry;
        if (!g.getAttribute('aAO')) {
          const c = g.getAttribute('color');
          if (c) { g.setAttribute('aAO', c); g.deleteAttribute('color'); }
          else g.setAttribute('aAO', new BufferAttribute(new Float32Array(g.getAttribute('position').count * 4).fill(1), 4));
          if (!g.getAttribute('uv')) g.setAttribute('uv', new BufferAttribute(new Uint8Array(g.getAttribute('position').count * 2), 2, true));
        }
        m.material = mats.get(id.material, cutOf(id.group, id.part));
        if (id.material === 'glass') m.renderOrder = 5;
        if (['body', 'canopy', 'lights', 'wheels'].includes(id.group) && !/inner|louvre|vane|discHoles|bell|frame/.test(id.part)) m.layers.enable(MIRROR_LAYER);
      });
    };

    for (const src of [...root.children]) {
      const node = src.clone(true);
      node.updateMatrixWorld(true);
      const isWheel = node.name in WHEEL_NODES;
      const id = parseNode(node.name);
      const group = isWheel ? 'wheels' : id?.group ?? '';
      dress(node);
      box.setFromObject(node);
      const centre = box.getCenter(new Vector3());
      const rule = ASSEMBLY.find((r) => r.match.test(node.name));
      const left = isWheel ? WHEEL_NODES[node.name as keyof typeof WHEEL_NODES].side < 0 : /_L$/.test(node.name);
      node.matrixAutoUpdate = false;
      const piece: Piece = { node, base: node.matrix.clone(), centre, rule, sign: rule?.mirror && left ? -1 : 1, group };

      if (isWheel) {
        const spin = new Group();
        spin.add(...node.children);
        node.add(spin);
        const cfg = WHEEL_NODES[node.name as keyof typeof WHEEL_NODES];
        wheels.push({ node: spin, r: cfg.r, side: cfg.side });
      }
      if (/Rotor__steel$/.test(node.name)) rotors.push({ node, base: piece.base, centre, ratio: 1 });

      if (node.name === CELLS.node) {
        // the pack: one cell mesh, a few hundred instances
        const mesh = node as Mesh;
        const nx = Math.floor((CELLS.x[1] - CELLS.x[0]) / CELLS.pitch) + 1, nz = Math.floor((CELLS.z[1] - CELLS.z[0]) / CELLS.pitch) + 1;
        const inst = new InstancedMesh(mesh.geometry, mesh.material, nx * nz);
        const m = new Matrix4();
        for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) inst.setMatrixAt(i * nz + j, m.makeTranslation(CELLS.x[0] + i * CELLS.pitch, CELLS.y, CELLS.z[0] + j * CELLS.pitch).multiply(piece.base));
        inst.computeBoundingSphere();
        inst.matrixAutoUpdate = false;
        piece.node = inst; piece.base = new Matrix4(); piece.centre.set(0, 0.2, 0);
      }
      if (INTERNALS.includes(group)) internals.push(piece.node);
      pieces.push(piece);
      (UNSPRUNG.includes(group) ? unsprung : sprung).add(piece.node);
    }
    return { mats, top, sprung, unsprung, pieces, rotors, wheels, internals };
  }, [assets]);

  useEffect(() => () => rig.mats.dispose(), [rig]);
  useEffect(() => { void quality; }, [quality]);

  const memo = useMemo(() => ({ assembly: -1 }), []);
  useFrame((_, dt) => {
    const { top, sprung, pieces, rotors, wheels, internals } = rig;
    top.visible = film.car > 0.5;
    paintBlend.tick(dt); wheelBlend.tick(dt);
    if (!top.visible) return;
    top.position.y = film.lift;

    if (memo.assembly !== film.assembly) {
      memo.assembly = film.assembly;
      for (const { node, base, centre, rule, sign } of pieces) {
        if (!rule) continue;
        const t = clamp((film.assembly - rule.t[0]) / (rule.t[1] - rule.t[0]));
        node.visible = t > 0;
        const k = 1 - settle(t);
        const [x, y, z] = rule.from;
        T.makeTranslation(x * k, y * k, z * k * sign);
        if (rule.spin && k > 0) {
          const s = 1 - settle(clamp(t * 1.15)); // rotation finishes first, the last stretch is a straight insertion
          R.makeRotationFromQuaternion(Q.setFromEuler(E.set(rule.spin[0] * s * sign, rule.spin[1] * s * sign, rule.spin[2] * s)));
          C.makeTranslation(centre.x, centre.y, centre.z); Ci.makeTranslation(-centre.x, -centre.y, -centre.z);
          T.multiply(C).multiply(R).multiply(Ci);
        }
        node.matrix.multiplyMatrices(T, base);
        node.matrixWorldNeedsUpdate = true;
      }
    }

    const internal = film.p < 0.5605;
    for (const o of internals) if (!internal) o.visible = false;
    if (internal && memo.assembly === 1) for (const o of internals) o.visible = true;

    if (film.assembly === 1 && film.pulse > 0) {
      for (const r of rotors) {
        C.makeTranslation(r.centre.x, r.centre.y, r.centre.z); Ci.makeTranslation(-r.centre.x, -r.centre.y, -r.centre.z);
        R.makeRotationZ(-(film.p - 0.43) * 90 * r.ratio);
        r.node.matrix.copy(C).multiply(R).multiply(Ci).multiply(r.base);
        r.node.matrixWorldNeedsUpdate = true;
      }
    }
    // wheel angle is travelled distance over rolling radius
    for (const w of wheels) w.node.rotation.z = (film.dist / w.r) * w.side;

    // suspension: squat and dive from acceleration, a fine heave from the surface
    const d = film.dist;
    sprung.rotation.z = film.pitch * 0.0095;
    sprung.position.y = film.speed * (Math.sin(d * 0.21) * 0.0042 + Math.sin(d * 0.53 + 1.3) * 0.0024) - Math.abs(film.pitch) * 0.004;
    sprung.rotation.x = film.speed * Math.sin(d * 0.13) * 0.0022;
  });

  return <primitive object={rig.top} />;
}
