import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, InstancedMesh, Object3D } from 'three';
import type { finishRuns } from '../../../utils/interiors.ts';
import type { Triple } from './Parts.tsx';
import SurfaceMaterial from './SurfaceMaterial.tsx';

type Runs = ReturnType<typeof finishRuns>;
export type Part = { position: Triple; size: Triple; color: string; angle?: number };
// Shallow relief keeps even an unframed artwork in front of the trim.
// Instance every board and moulding on a floor in one draw call.
function components(runs: Runs) {
  const pieces: Part[] = [];
  for (const { x, z, side, vertical, length: L, bottom, top, style, paint } of runs) {
    const { panel, accent, trim } = style;
    const strip = (lo: number, hi: number, tint: string, depth: number, span = L, offset = 0) => {
      const a = Math.max(bottom, lo),
        b = Math.min(top, hi);
      if (b <= a || span <= 0) return;
      const y = (a + b) / 2,
        normal = (side * depth) / 2;
      pieces.push({
        color: tint,
        position: vertical ? [x + normal, y, z + offset] : [x + offset, y, z + normal],
        size: vertical ? [depth, b - a, span] : [span, b - a, depth],
      });
    };
    if (paint) strip(bottom, top, style.paint, 0.0015);
    if (trim === 'none') continue;
    const rail = Math.min(top - 0.06, style.rail);
    if (bottom === 0 && trim !== 'skirting') {
      strip(0, rail, panel, 0.003);
      if (trim === 'panels' && L > 0.34 && rail > 0.31) {
        const count = Math.max(1, Math.round(L / 1.06)),
          step = L / count;
        for (let i = 0; i < count; i++) {
          const center = -L / 2 + (i + 0.5) * step,
            span = step - 0.13;
          strip(0.137, 0.15, accent, 0.007, span, center);
          strip(rail - 0.105, rail - 0.092, accent, 0.007, span, center);
          for (const n of [-1, 1])
            strip(0.15, rail - 0.105, accent, 0.007, 0.013, center + (n * (span - 0.013)) / 2);
        }
      } else if (trim === 'fluted') {
        const count = Math.ceil(L / 0.058),
          step = L / count;
        for (let i = 0; i < count; i++)
          strip(0.08, rail - 0.03, accent, 0.006, step * 0.19, -L / 2 + step * (i + 0.5));
      }
      strip(rail - 0.032, rail, panel, 0.008);
      strip(rail, rail + 0.017, accent, 0.009);
    }
    strip(0, 0.078, panel, 0.007);
    strip(0.078, 0.091, accent, 0.009);
    if (top > 1.65 && bottom < top - 0.08) {
      strip(top - 0.055, top, panel, 0.006);
      strip(top - 0.069, top - 0.055, accent, 0.008);
    }
  }
  return pieces;
}
export default function Joinery({ runs }: { runs: Runs }) {
  const parts = useMemo(() => components(runs), [runs]);
  return <Boards parts={parts} />;
}
export function Boards({ parts, cast = false }: { parts: Part[]; cast?: boolean }) {
  const mesh = useRef<InstancedMesh>(null!);
  useLayoutEffect(() => {
    if (!parts.length) return;
    const temp = new Object3D(),
      color = new Color(),
      m = mesh.current;
    parts.forEach(({ size, position, color: tint, angle }, i) => {
      temp.position.set(...position);
      temp.rotation.z = angle ?? 0;
      temp.scale.set(...size);
      temp.updateMatrix();
      m.setMatrixAt(i, temp.matrix);
      m.setColorAt(i, color.set(tint));
    });
    m.instanceMatrix.needsUpdate = true;
    m.instanceColor!.needsUpdate = true;
    m.computeBoundingSphere();
  }, [parts]);
  return parts.length ? (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, parts.length]}
      raycast={() => null}
      castShadow={cast}
      userData={cast ? { roofFrame: true } : { joinery: true }}
      receiveShadow
    >
      <boxGeometry />
      <SurfaceMaterial roughness={0.79} />
    </instancedMesh>
  ) : null;
}
