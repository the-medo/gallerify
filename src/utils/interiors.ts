import type { Rug, InteriorFinish } from '../lib/interiors.ts';
import type { ExhibitionScene } from '../lib/publication.ts';
import { inRoom, stairRect, type FloorRoom, type Rect } from './floors.ts';
import type { WalkSpace, WalkPosition } from './walking.ts';
import { wallPanels } from './wallGeometry.ts';
import { wallBasis } from './artworkGeometry.ts';
import type { WallMap } from './types.ts';

export function styleInRoom(
  finishes: InteriorFinish[] | undefined,
  floor: number,
  room: FloorRoom,
) {
  if (!finishes) return;
  for (let i = finishes.length - 1; i >= 0; i--) {
    const f = finishes[i];
    if (f.floor === floor && inRoom(room, f)) return f;
  }
}

export function rugCorners(r: Pick<Rug, 'x' | 'z' | 'width' | 'depth' | 'angle'>) {
  const rad = (r.angle * Math.PI) / 180,
    cos = Math.cos(rad),
    sin = Math.sin(rad);
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([i, j]) => ({
    x: r.x + (i * r.width * cos + j * r.depth * sin) / 2,
    z: r.z + (j * r.depth * cos - i * r.width * sin) / 2,
  }));
}
// Compare both pairs of axes. Diagonal runners can pass through narrow doorways.
function intersects(a: WalkPosition[], b: WalkPosition[]) {
  for (const shape of [a, b])
    for (const i of [0, 1]) {
      const dx = shape[i + 1].x - shape[i].x,
        dz = shape[i + 1].z - shape[i].z;
      const project = (p: WalkPosition) => p.x * dz - p.z * dx;
      const first = a.map(project),
        second = b.map(project);
      if (
        Math.min(...first) >= Math.max(...second) - 1e-7 ||
        Math.min(...second) >= Math.max(...first) - 1e-7
      )
        return false;
    }
  return true;
}
export function rugsIssue(scene: ExhibitionScene, space: WalkSpace, floor: number) {
  const rugs = scene.experience?.rugs?.filter((r) => r.floor === floor);
  if (!rugs?.length) return null;
  const { width, height } = space;
  const cuts: Rect[] = (scene.architecture?.courtyards ?? []).filter((c) => c.floor === floor);
  for (const level of [floor - 1, floor]) {
    const stair = scene.upperFloors?.[level]?.stair;
    if (stair) cuts.push(stairRect(stair));
  }
  const rect = (r: Rect) =>
    rugCorners({ ...r, x: r.x + r.width / 2, z: r.z + r.depth / 2, angle: 0 });
  const fixed = cuts.map(rect);
  const seen: WalkPosition[][] = [];
  for (const rug of rugs) {
    if (
      !(
        rug.width >= 0.5 &&
        rug.width <= 12 &&
        rug.depth >= 0.5 &&
        rug.depth <= 12 &&
        rug.angle >= 0 &&
        rug.angle <= 360
      )
    )
      return 'Use dimensions from 0.5 to 12 m and a rotation of 0–360°.';
    const corners = rugCorners(rug);
    if (corners.some((p) => p.x < 0 || p.z < 0 || p.x > width || p.z > height))
      return 'Keep all four rug corners inside this floor.';
    const xs = corners.map((p) => p.x),
      zs = corners.map((p) => p.z);
    const left = Math.min(...xs),
      right = Math.max(...xs),
      back = Math.min(...zs),
      front = Math.max(...zs);
    if (
      fixed.some((c) => intersects(c, corners)) ||
      space.obstacles.some((w) => {
        const x = w.minX + width / 2,
          z = w.minZ + height / 2;
        if (x >= right || z >= front || w.maxX + width / 2 <= left || w.maxZ + height / 2 <= back)
          return false;
        return intersects(rect({ x, z, width: w.maxX - w.minX, depth: w.maxZ - w.minZ }), corners);
      })
    )
      return 'Keep rugs clear of walls, stairs and courtyards. Furniture can stand on a rug.';
    if (seen.some((c) => intersects(c, corners))) return 'Move this rug clear of the other rugs.';
    seen.push(corners);
  }
  return null;
}

// Cut each wall face independently at room boundaries, windows and doors. A single
// perimeter wall can span several rooms. Neither the wall IDs nor the hanging
// coordinates should change when painting one part of that wall.
export function finishRuns(
  walls: WallMap,
  rooms: FloorRoom[],
  styles: (InteriorFinish | undefined)[],
) {
  const runs: {
    wallId: string;
    x: number;
    z: number;
    length: number;
    vertical: boolean;
    side: number;
    bottom: number;
    top: number;
    style: InteriorFinish;
    paint: boolean;
  }[] = [];
  if (!styles.some(Boolean)) return runs;
  for (const wall of Object.values(walls)) {
    if (wall.glass) continue;
    const t = wallBasis(wall),
      v = t.x === 0;
    const along = v ? wall.line.start.y : wall.line.start.x,
      across = v ? wall.line.start.x : wall.line.start.y;
    const dir = v ? t.z : t.x,
      half = (wall.thickness ?? 0.25) / 2;
    const panels = wallPanels(wall, walls);
    for (const side of [-1, 1]) {
      const offset = across + side * half;
      const front = (v ? -dir : dir) === side;
      const custom = front ? wall.front : wall.back;
      rooms.forEach((room, i) => {
        const style = styles[i];
        if (!style) return;
        for (const a of room.areas) {
          const fixed = v ? a.x : a.z,
            from = v ? a.z : a.x;
          if (offset < fixed || offset >= fixed + (v ? a.width : a.depth)) continue;
          for (const panel of panels) {
            const start = along + dir * panel.start,
              end = along + dir * panel.end;
            const low = Math.max(from, Math.min(start, end)),
              high = Math.min(from + (v ? a.depth : a.width), Math.max(start, end));
            if (high - low < 0.001) continue;
            runs.push({
              wallId: wall.id,
              x: v ? offset : (low + high) / 2,
              z: v ? (low + high) / 2 : offset,
              length: high - low,
              side,
              vertical: v,
              style,
              paint: !custom && !style.keepWalls,
              bottom: Math.max(0, panel.bottom),
              top: panel.top,
            });
          }
        }
      });
    }
  }
  return runs;
}
