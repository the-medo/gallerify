import { useMemo, useEffect } from 'react';
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Shape, ShapeGeometry } from 'three';
import type { Rooflight } from '../../../utils/architecture.ts';
import { Boards, type Part } from './Joinery.tsx';

// Local x is the cross section, z is the length of the ridge. Both ends are
// glazed. Only the curb, longitudinal rails and transverse ribs cast shadows.
export default function RoofWindow({ light, top }: { light: Rooflight; top: number }) {
  const { x, z, width: w, depth: d, bays, frame, style, id } = light;
  const { glass, ends, ribs, posts } = useMemo(() => {
    const rise = style === 'grid' ? 0 : Math.min(w * (style === 'ridge' ? 0.28 : 0.36), 1.6);
    const n = style === 'vault' ? 20 : style === 'ridge' ? 2 : 1;
    const profile = Array.from({ length: n + 1 }, (_, i) => ({
      x: w * (i / n - 0.5),
      y: rise * Math.sin((i * Math.PI) / n),
    }));
    const a: number[] = [];
    const ribs = profile.slice(1).map((b, i) => {
      const p = profile[i];
      for (const [v, side] of [
        [p, 1],
        [b, 1],
        [p, -1],
        [p, -1],
        [b, 1],
        [b, -1],
      ] as const)
        a.push(v.x, v.y, (side * d) / 2);
      return {
        x: (b.x + p.x) / 2,
        y: (b.y + p.y) / 2,
        len: Math.hypot(b.x - p.x, b.y - p.y),
        angle: Math.atan2(b.y - p.y, b.x - p.x),
      };
    });
    const glass = new BufferGeometry();
    glass.setAttribute('position', new Float32BufferAttribute(a, 3));
    glass.computeVertexNormals();
    const shape = new Shape();
    profile.forEach(({ x, y }, i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
    shape.closePath();
    const ends = rise ? new ShapeGeometry(shape) : undefined;
    const cols = style === 'ridge' ? 2 : style === 'vault' ? 4 : Math.max(1, Math.ceil(w / 1.1));
    const posts = Array.from({ length: cols - 1 }, (_, i) => ({
      x: w * ((i + 1) / cols - 0.5),
      y: rise * Math.sin(((i + 1) * Math.PI) / cols),
    }));
    return { glass, ends, ribs, posts };
  }, [w, d, style]);
  useEffect(
    () => () => {
      glass.dispose();
      ends?.dispose();
    },
    [glass, ends],
  );
  const parts = useMemo(() => {
    const pieces: Part[] = [];
    for (const side of [-1, 1]) {
      pieces.push(
        {
          position: [side * (w / 2 + 0.017), -0.047, 0],
          size: [0.104, 0.158, d + 0.14],
          color: frame,
        },
        { position: [0, -0.047, side * (d / 2 + 0.017)], size: [w, 0.158, 0.104], color: frame },
      );
      for (const { x, y } of posts)
        if (y > 0)
          pieces.push({
            position: [x, y / 2, (side * d) / 2],
            size: [0.039, y, 0.043],
            color: frame,
          });
    }
    for (const { x, y } of posts)
      pieces.push({ position: [x, y, 0], size: [0.038, 0.06, d], color: frame });
    for (let i = 0; i <= bays; i++)
      for (const { x, y, len, angle } of ribs)
        pieces.push({
          position: [x, y, d * (i / bays - 0.5)],
          size: [len + 0.018, 0.074, 0.044],
          angle,
          color: frame,
        });
    return pieces;
  }, [posts, ribs, bays, frame, w, d]);
  const pane = (
    <meshStandardMaterial
      color="#b4dae5"
      opacity={0.15}
      transparent
      depthWrite={false}
      roughness={0.16}
      side={DoubleSide}
    />
  );
  return (
    <group position={[x + w / 2, top + 0.078, z + d / 2]} userData={{ rooflight: id }}>
      <mesh geometry={glass}>{pane}</mesh>
      {ends &&
        [-1, 1].map((side) => (
          <mesh key={side} geometry={ends} position-z={(side * d) / 2}>
            {pane}
          </mesh>
        ))}
      <Boards parts={parts} cast />
    </group>
  );
}
