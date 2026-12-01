import type { GallerySetup } from '../lib/gallery.ts';
import type { TWall } from './types.ts';
import { wallBasis } from './artworkGeometry.ts';

export function splitWall(setup: GallerySetup, wall: TWall, at: number, newId: string) {
  const t = wallBasis(wall);
  if (!Number.isFinite(at) || at < 0.25 || at > t.length - 0.25)
    throw new Error('Leave at least 25 cm on both sides of the split.');
  if (wall.openings?.some((o) => at > o.start - 0.05 && at < o.end + 0.05))
    throw new Error('Split on solid wall outside the doorway.');
  const point = { x: wall.line.start.x + t.x * at, y: wall.line.start.y + t.z * at };
  const first = {
    ...wall,
    line: { start: wall.line.start, end: point },
    openings: wall.openings?.filter((o) => o.end <= at),
  };
  const second = {
    ...wall,
    id: newId,
    line: { start: point, end: wall.line.end },
    openings: wall.openings
      ?.filter((o) => o.start >= at)
      .map((o) => ({ start: o.start - at, end: o.end - at })),
  };
  return {
    walls: setup.walls.flatMap((w) => (w.id === wall.id ? [first, second] : [w])),
    placements: setup.placements.map((p) =>
      p.wallId === wall.id && p.u >= at ? { ...p, wallId: newId, u: p.u - at } : p,
    ),
  };
}
export function mergeWalls(setup: GallerySetup, wall: TWall, other: TWall) {
  const t = wallBasis(wall),
    b = wallBasis(other),
    direction = t.x * b.x + t.z * b.z;
  const dx = other.line.start.x - wall.line.start.x,
    dz = other.line.start.y - wall.line.start.y;
  const start = dx * t.x + dz * t.z,
    end = start + direction * b.length;
  if (
    wall.id === other.id ||
    Math.abs(direction) !== 1 ||
    Math.abs(dx * t.z - dz * t.x) > 1e-6 ||
    !(Math.abs(Math.min(start, end) - t.length) < 1e-6 || Math.abs(Math.max(start, end)) < 1e-6)
  )
    throw new Error('Select two adjoining collinear walls.');
  const face = (w: TWall, front: boolean) =>
    JSON.stringify((front ? w.front : w.back) ?? { textureId: w.textureId });
  if (
    face(wall, true) !== face(other, direction === 1) ||
    face(wall, false) !== face(other, direction !== 1) ||
    (wall.height ?? 2.25) !== (other.height ?? 2.25) ||
    (wall.thickness ?? 0.25) !== (other.thickness ?? 0.25)
  )
    throw new Error('Match the wall heights, thicknesses and face finishes before merging.');
  const min = Math.min(0, start, end),
    max = Math.max(t.length, start, end);
  const point = (u: number) => ({ x: wall.line.start.x + t.x * u, y: wall.line.start.y + t.z * u });
  const openings = [
    ...(wall.openings ?? []),
    ...(other.openings ?? []).map((o) => {
      const a = start + direction * o.start,
        b = start + direction * o.end;
      return { start: Math.min(a, b), end: Math.max(a, b) };
    }),
  ]
    .map((o) => ({ start: o.start - min, end: o.end - min }))
    .sort((a, b) => a.start - b.start);
  return {
    walls: setup.walls
      .filter((w) => w.id !== other.id)
      .map((w) =>
        w.id === wall.id ? { ...wall, line: { start: point(min), end: point(max) }, openings } : w,
      ),
    placements: setup.placements.map((p) =>
      p.wallId === wall.id
        ? { ...p, u: p.u - min }
        : p.wallId === other.id
        ? {
            ...p,
            wallId: wall.id,
            u: start + direction * p.u - min,
            side: (direction * p.side) as 1 | -1,
          }
        : p,
    ),
  };
}
