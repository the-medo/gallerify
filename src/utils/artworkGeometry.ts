import type { ArtworkPlacement } from '../lib/artwork.ts';
import type { TWall, WallMap } from './types.ts';
import { solidIntervals, WALL_THICKNESS } from './wallGeometry.ts';

// Existing walls are centered at y=1 with a height of 2.5; their visible top is 2.25m.
export const HANGING_TOP = 2.25;
export const FRAME_MARGIN = 0.04;
const EPSILON = 0.00001;

export function wallBasis(wall: TWall) {
  const { start, end } = wall.line;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  return { x: (end.x - start.x) / length, z: (end.y - start.y) / length, length };
}

export function solidFace(wall: TWall, normal: { x: number; y: number; z: number }) {
  const dir = wallBasis(wall);
  return (
    !wall.glass && Math.abs(normal.y) < 0.1 && Math.abs(normal.x * dir.x + normal.z * dir.z) < 0.1
  );
}

export function hangingSurface(wall: TWall, walls: WallMap) {
  const tangent = wallBasis(wall);
  const { start } = wall.line;
  const project = (point: { x: number; y: number }) =>
    (point.x - start.x) * tangent.x + (point.y - start.y) * tangent.z;
  const collinear = (point: { x: number; y: number }) =>
    Math.abs((point.x - start.x) * tangent.z - (point.y - start.y) * tangent.x) < EPSILON;
  const intervals = Object.values(walls)
    .filter((item) => collinear(item.line.start) && collinear(item.line.end))
    .map((item) => [
      Math.min(project(item.line.start), project(item.line.end)),
      Math.max(project(item.line.start), project(item.line.end)),
    ])
    .sort((a, b) => a[0] - b[0]);
  let min = intervals[0][0],
    max = intervals[0][1];
  for (const [a, b] of intervals) {
    if (a <= max + EPSILON) max = Math.max(max, b);
    else if (min <= EPSILON && max >= tangent.length - EPSILON) break;
    else {
      min = a;
      max = b;
    }
  }
  return { min: min + FRAME_MARGIN, max: max - FRAME_MARGIN, ...tangent };
}

export function outerSize(placement: ArtworkPlacement) {
  const frame = placement.frame;
  const border = frame ? frame.mount + (frame.style === 'none' ? 0 : frame.thickness) : 0;
  return { width: placement.width + 2 * border, height: placement.height + 2 * border };
}

export function faceCoordinates(p: ArtworkPlacement, wall: TWall, side: 1 | -1, walls: WallMap) {
  const anchor = walls[p.wallId];
  if (!anchor) return null;
  const a = wallBasis(anchor),
    b = wallBasis(wall);
  const dx = anchor.line.start.x - wall.line.start.x,
    dz = anchor.line.start.y - wall.line.start.y;
  const sign = a.x * b.x + a.z * b.z;
  if (Math.abs(sign) < 0.99 || p.side * sign !== side || Math.abs(dx * b.z - dz * b.x) > EPSILON)
    return null;
  return { center: (dx * b.x + dz * b.z + p.u * sign) * side, direction: sign * side };
}

export function placementsOverlap(
  a: ArtworkPlacement,
  b: ArtworkPlacement,
  walls: WallMap,
  gap = 0,
) {
  const coord = faceCoordinates(b, walls[a.wallId], a.side, walls);
  if (!coord) return false;
  const first = outerSize(a),
    second = outerSize(b);
  return (
    Math.abs(a.u * a.side - coord.center) < (first.width + second.width) / 2 + gap - EPSILON &&
    Math.abs(a.elevation - b.elevation) < (first.height + second.height) / 2 + gap - EPSILON
  );
}

export function placementIssue(placement: ArtworkPlacement, walls: WallMap): string | null {
  const wall = walls[placement.wallId];
  if (!wall) return 'Choose a wall for this artwork.';
  if (
    ![placement.u, placement.elevation, placement.width, placement.height].every(Number.isFinite) ||
    placement.width < 0.05 ||
    placement.height < 0.05
  )
    return 'Artwork dimensions must be at least 5 cm.';
  const { width, height } = outerSize(placement);
  const surface = hangingSurface(wall, walls);
  if (
    placement.u - width / 2 < surface.min - EPSILON ||
    placement.u + width / 2 > surface.max + EPSILON
  )
    return 'This artwork extends beyond the wall. Reduce its size or move it inward.';
  if (
    placement.elevation - height / 2 < FRAME_MARGIN - EPSILON ||
    placement.elevation + height / 2 > (wall.height ?? HANGING_TOP) - FRAME_MARGIN + EPSILON
  )
    return 'Keep the artwork between the floor and the top of the wall.';
  const normal = { x: -surface.z * placement.side, z: surface.x * placement.side };
  for (const other of Object.values(walls)) {
    const points = [other.line.start, other.line.end].map((point) => ({
      u: (point.x - wall.line.start.x) * surface.x + (point.y - wall.line.start.y) * surface.z,
      depth: (point.x - wall.line.start.x) * normal.x + (point.y - wall.line.start.y) * normal.z,
    }));
    if (
      points.every((point) => Math.abs(point.depth) < EPSILON) &&
      Math.max(points[0].u, points[1].u) > placement.u - width / 2 &&
      Math.min(points[0].u, points[1].u) < placement.u + width / 2
    ) {
      if (
        placement.elevation + height / 2 > (other.height ?? HANGING_TOP) - FRAME_MARGIN + EPSILON ||
        Math.abs((other.thickness ?? WALL_THICKNESS) - (wall.thickness ?? WALL_THICKNESS)) > EPSILON
      )
        return 'The frame extends past its supporting wall.';
      const direction = Math.sign(points[1].u - points[0].u);
      if (other.glass) return 'Choose a solid wall for this artwork.';
      for (const pane of other.windows ?? []) {
        const a = points[0].u + direction * pane.start,
          b = points[0].u + direction * pane.end;
        if (
          Math.max(a, b) + FRAME_MARGIN > placement.u - width / 2 &&
          Math.min(a, b) - FRAME_MARGIN < placement.u + width / 2 &&
          pane.top + FRAME_MARGIN > placement.elevation - height / 2 &&
          pane.sill - FRAME_MARGIN < placement.elevation + height / 2
        )
          return 'A window interrupts this hanging surface.';
      }
      for (const opening of other.openings ?? []) {
        const a = points[0].u + direction * opening.start,
          b = points[0].u + direction * opening.end;
        if (
          Math.max(a, b) + FRAME_MARGIN > placement.u - width / 2 &&
          Math.min(a, b) - FRAME_MARGIN < placement.u + width / 2
        )
          return 'A doorway interrupts this hanging surface.';
      }
    }
    if (
      Math.abs(points[0].u - points[1].u) < EPSILON &&
      Math.abs(points[0].u - placement.u) < width / 2 + (other.thickness ?? WALL_THICKNESS) / 2 &&
      placement.elevation - height / 2 < (other.height ?? HANGING_TOP) &&
      solidIntervals(other, walls).some((span) => {
        const direction = Math.sign(points[1].depth - points[0].depth);
        const a = points[0].depth + direction * span.start,
          b = points[0].depth + direction * span.end;
        const face = (wall.thickness ?? WALL_THICKNESS) / 2 + 0.012;
        return Math.min(a, b) <= face + (placement.frame?.depth ?? 0) && Math.max(a, b) > face;
      })
    )
      return 'A joining wall blocks this position. Move the artwork away from the corner.';
  }
  return null;
}

export function placementTransform(
  placement: ArtworkPlacement,
  wall: TWall,
  width: number,
  height: number,
  lift = 0,
) {
  const tangent = wallBasis(wall);
  const nx = -tangent.z * placement.side;
  const nz = tangent.x * placement.side;
  const offset =
    lift +
    (wall.thickness ?? WALL_THICKNESS) / 2 +
    0.012 +
    (placement.frame?.style !== 'none' ? placement.frame?.depth ?? 0 : 0);
  return {
    position: [
      wall.line.start.x + tangent.x * placement.u + nx * offset - width / 2,
      placement.elevation,
      wall.line.start.y + tangent.z * placement.u + nz * offset - height / 2,
    ] as [number, number, number],
    rotation: [0, Math.atan2(nx, nz), 0] as [number, number, number],
  };
}

export function placementAtPoint(
  wall: TWall,
  point: { x: number; y: number; z: number },
  normal: { x: number; z: number },
  width: number,
  height: number,
) {
  const tangent = wallBasis(wall);
  return {
    wallId: wall.id,
    side: (normal.x * -tangent.z + normal.z * tangent.x >= 0 ? 1 : -1) as 1 | -1,
    u:
      (point.x + width / 2 - wall.line.start.x) * tangent.x +
      (point.z + height / 2 - wall.line.start.y) * tangent.z,
    elevation: point.y,
  };
}

export const byStack = (a: ArtworkPlacement, b: ArtworkPlacement) =>
  (a.stackOrder ?? 0) - (b.stackOrder ?? 0);

// Placement order drives list numbering and the spotlight budget. Only
// overlapping pieces need a separate, bounded drawing order.
export function bringFramesForward(placements: ArtworkPlacement[], front: Set<string>) {
  const ranked = placements
    .filter((p) => p.stackOrder || front.has(p.id))
    .sort((a, b) => Number(front.has(a.id)) - Number(front.has(b.id)) || byStack(a, b));
  const order = new Map(ranked.map((p, i) => [p.id, i + 1]));
  return placements.map((p) => {
    const stackOrder = order.get(p.id);
    return stackOrder === p.stackOrder ? p : { ...p, stackOrder };
  });
}

const depth = (p: ArtworkPlacement) => (p.frame && p.frame.style !== 'none' ? p.frame.depth : 0);

// A small depth separation keeps coplanar images from flickering and makes
// the visible frame the one hit by the next pointer press.
export function liftAbove(
  p: ArtworkPlacement,
  others: ArtworkPlacement[],
  walls: WallMap,
  lifts: Map<string, number>,
) {
  let lift = 0;
  for (const q of others) {
    if (q.id !== p.id && placementsOverlap(p, q, walls)) {
      lift = Math.max(lift, (lifts.get(q.id) ?? 0) + depth(q) + 0.008);
    }
  }
  return lift;
}
export function frameLifts(placements: ArtworkPlacement[], walls: WallMap, front?: string | null) {
  const lifts = new Map<string, number>(),
    seen: ArtworkPlacement[] = [];
  const onFloor = placements.filter((p) => walls[p.wallId]);
  onFloor.sort((a, b) => Number(a.id === front) - Number(b.id === front) || byStack(a, b));
  for (const p of onFloor) {
    const lift = liftAbove(p, seen, walls, lifts);
    if (lift) lifts.set(p.id, lift);
    seen.push(p);
  }
  return lifts;
}
