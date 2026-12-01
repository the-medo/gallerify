import type { ArtworkPlacement } from '../lib/artwork.ts';
import type { TWall, WallMap } from './types.ts';
import { solidIntervals, WALL_THICKNESS } from './wallGeometry.ts';

// Existing walls are centered at y=1 with a height of 2.5; their visible top is 2.25m.
export const HANGING_TOP = 2.25;
const MARGIN = 0.04;
const EPSILON = 0.00001;

export function wallBasis(wall: TWall) {
  const { start, end } = wall.line;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  return { x: (end.x - start.x) / length, z: (end.y - start.y) / length, length };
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
  return { min: min + MARGIN, max: max - MARGIN, ...tangent };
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
    placement.elevation - height / 2 < MARGIN - EPSILON ||
    placement.elevation + height / 2 > (wall.height ?? HANGING_TOP) - MARGIN + EPSILON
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
        placement.elevation + height / 2 > (other.height ?? HANGING_TOP) - MARGIN + EPSILON ||
        Math.abs((other.thickness ?? WALL_THICKNESS) - (wall.thickness ?? WALL_THICKNESS)) > EPSILON
      )
        return 'The frame extends past its supporting wall.';
      const direction = Math.sign(points[1].u - points[0].u);
      for (const opening of other.openings ?? []) {
        const a = points[0].u + direction * opening.start,
          b = points[0].u + direction * opening.end;
        if (
          Math.max(a, b) + MARGIN > placement.u - width / 2 &&
          Math.min(a, b) - MARGIN < placement.u + width / 2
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
) {
  const tangent = wallBasis(wall);
  const nx = -tangent.z * placement.side;
  const nz = tangent.x * placement.side;
  const offset =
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
