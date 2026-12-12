import type { GallerySetup } from '../lib/gallery.ts';
import type { TWall } from './types.ts';
import type { ArtworkPlacement } from '../lib/artwork.ts';
import { floorsOf } from './floors.ts';
import { anchorKey } from './navigation.ts';
import { fitFrame } from './dragPlacement.ts';
import { applyPlacements } from './directEditing.ts';
import { placementIssue, faceCoordinates, wallBasis } from './artworkGeometry.ts';

export function splitWall(setup: GallerySetup, wall: TWall, at: number, newId: string) {
  const t = wallBasis(wall);
  if (!Number.isFinite(at) || at < 0.25 || at > t.length - 0.25)
    throw new Error('Leave at least 25 cm on both sides of the split.');
  if (wall.openings?.some((o) => at > o.start - 0.05 && at < o.end + 0.05))
    throw new Error('Split on solid wall outside the doorway.');
  if (wall.windows?.some((o) => at > o.start - 0.1 && at < o.end + 0.1))
    throw new Error('Split at least 10 cm away from a window.');
  const point = { x: wall.line.start.x + t.x * at, y: wall.line.start.y + t.z * at };
  const first = {
    ...wall,
    line: { start: wall.line.start, end: point },
    windows: wall.windows?.filter((o) => o.end <= at),
    openings: wall.openings?.filter((o) => o.end <= at),
  };
  const second = {
    ...wall,
    id: newId,
    line: { start: point, end: wall.line.end },
    windows: wall.windows
      ?.filter((o) => o.start >= at)
      .map((o) => ({ ...o, start: o.start - at, end: o.end - at })),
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
    !!wall.glass !== !!other.glass ||
    face(wall, true) !== face(other, direction === 1) ||
    face(wall, false) !== face(other, direction !== 1) ||
    (wall.height ?? 2.25) !== (other.height ?? 2.25) ||
    (wall.thickness ?? 0.25) !== (other.thickness ?? 0.25)
  )
    throw new Error(
      'Match the wall materials, heights, thicknesses and face finishes before merging.',
    );
  const min = Math.min(0, start, end),
    max = Math.max(t.length, start, end);
  const point = (u: number) => ({ x: wall.line.start.x + t.x * u, y: wall.line.start.y + t.z * u });
  const windows = [
    ...(wall.windows ?? []),
    ...(other.windows ?? []).map((o) => {
      const a = start + direction * o.start,
        b = start + direction * o.end;
      return { ...o, start: Math.min(a, b), end: Math.max(a, b) };
    }),
  ]
    .map((o) => ({ ...o, start: o.start - min, end: o.end - min }))
    .sort((a, b) => a.start - b.start);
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
        w.id === wall.id
          ? {
              ...wall,
              line: { start: point(min), end: point(max) },
              windows: windows.length ? windows : undefined,
              openings,
            }
          : w,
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

// A wall edit changes the supporting geometry. Preserve relative horizontal
// position and real hanging height, with physical fit taking priority at edges.
export function wallAttachments(
  before: GallerySetup,
  after: GallerySetup,
  floor: number,
  mapped = false,
) {
  const old = Object.fromEntries(floorsOf(before)[floor].walls.map((w) => [w.id, w]));
  const walls = Object.fromEntries(floorsOf(after)[floor].walls.map((w) => [w.id, w]));
  const displaced: ArtworkPlacement[] = [],
    smaller: ArtworkPlacement[] = [],
    changed: ArtworkPlacement[] = [];
  const originals = new Map(before.placements.map((p) => [p.id, p]));
  const placements = after.placements.flatMap((p) => {
    const from = originals.get(p.id);
    if (!from || !old[from.wallId]) return [p];
    const start = old[from.wallId],
      wall = walls[p.wallId];
    let next = p;
    if (!mapped && wall && start !== wall) {
      const a = wallBasis(start),
        b = wallBasis(wall);
      const reverse = a.x * b.x + a.z * b.z < 0;
      const ratio = from.u / a.length;
      next = {
        ...p,
        u: b.length * (reverse ? 1 - ratio : ratio),
        side: reverse ? (p.side === 1 ? -1 : 1) : p.side,
      };
    }
    // A work can be centered on a neighbouring segment beyond its anchor.
    // Rebind it to remaining solid support when the original segment is gone.
    if (!mapped && (!wall || from.u < 0 || from.u > wallBasis(start).length)) {
      for (const w of Object.values(walls)) {
        const c = faceCoordinates(from, w, 1, old) ?? faceCoordinates(from, w, -1, old);
        if (!c) continue;
        const t = wallBasis(w),
          a = wallBasis(start);
        const side = (from.side * (a.x * t.x + a.z * t.z)) as 1 | -1;
        const u = c.center * side;
        if (u < 0 || u > t.length) continue;
        next = { ...p, wallId: w.id, side, u };
        break;
      }
    }
    let fit = walls[next.wallId] && !placementIssue(next, walls) ? next : fitFrame(next, walls);
    if (!fit && walls[next.wallId] && !walls[next.wallId].glass) {
      const scaled = (factor: number) =>
        fitFrame({ ...next, width: next.width * factor, height: next.height * factor }, walls);
      let lo = 0.05 / Math.min(next.width, next.height),
        hi = 1;
      fit = scaled(lo);
      if (fit) {
        for (let i = 0; i < 14; i++) {
          const mid = (lo + hi) / 2,
            trial = scaled(mid);
          if (trial) {
            fit = trial;
            lo = mid;
          } else hi = mid;
        }
        smaller.push(fit);
      }
    }
    if (!fit) {
      displaced.push(p);
      return [];
    }
    if (anchorKey(before, from) !== anchorKey(after, fit)) changed.push(fit);
    return [fit];
  });
  const tour = changed.length
    ? applyPlacements({ ...after, placements }, changed, false).tour
    : after.tour;
  return { placements, tour, smaller, displaced };
}
