import type { TPoint, TWall, WallMap } from './types.ts';

export const WALL_THICKNESS = 0.25;

const touches = (wall: TWall, point: TPoint) => {
  const { start, end } = wall.line;
  if (
    point.x < Math.min(start.x, end.x) ||
    point.x > Math.max(start.x, end.x) ||
    point.y < Math.min(start.y, end.y) ||
    point.y > Math.max(start.y, end.y)
  )
    return false;
  const u = Math.hypot(point.x - start.x, point.y - start.y);
  return !wall.openings?.some((o) => o.start < u && u < o.end);
};

// The generated layout contains axis-aligned wall segments. Give horizontal
// walls the junction square and stop vertical walls at its edge, so corners
// and T-junctions stay closed without overlapping any visible faces.
export function getWallDimensions(wall: TWall, walls: WallMap) {
  const { start, end } = wall.line;
  const horizontal = start.y === end.y;
  const halfThickness = (wall.thickness ?? WALL_THICKNESS) / 2;

  const extensionAt = (point: TPoint) => {
    const neighbors = Object.values(walls).filter(
      (other) => other.id !== wall.id && touches(other, point),
    );
    const hasHorizontalNeighbor = neighbors.some(
      (other) => other.line.start.y === other.line.end.y,
    );

    if (horizontal)
      return hasHorizontalNeighbor
        ? 0
        : Math.max(halfThickness, ...neighbors.map((n) => (n.thickness ?? WALL_THICKNESS) / 2));
    if (hasHorizontalNeighbor)
      return -Math.max(
        ...neighbors
          .filter((n) => n.line.start.y === n.line.end.y)
          .map((n) => (n.thickness ?? WALL_THICKNESS) / 2),
      );
    return neighbors.length > 0 ? 0 : halfThickness;
  };

  const startExtension = extensionAt(start);
  const endExtension = extensionAt(end);
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const centerOffset = (endExtension - startExtension) / 2;

  return {
    length: length + startExtension + endExtension,
    center: {
      x: (start.x + end.x) / 2 + ((end.x - start.x) / length) * centerOffset,
      y: (start.y + end.y) / 2 + ((end.y - start.y) / length) * centerOffset,
    },
  };
}

// Distances along the wall's directed line. Only outer ends receive the junction adjustment.
export function solidIntervals(wall: TWall, walls: WallMap) {
  const { length, center } = getWallDimensions(wall, walls);
  const { start, end } = wall.line;
  const nominal = Math.hypot(end.x - start.x, end.y - start.y);
  const midpoint =
    ((center.x - start.x) * (end.x - start.x) + (center.y - start.y) * (end.y - start.y)) / nominal;
  let cursor = midpoint - length / 2;
  const intervals: { start: number; end: number }[] = [];
  for (const opening of wall.openings ?? []) {
    if (opening.start > cursor) intervals.push({ start: cursor, end: opening.start });
    cursor = opening.end;
  }
  if (midpoint + length / 2 > cursor) intervals.push({ start: cursor, end: midpoint + length / 2 });
  return intervals;
}

export function wallIssue(wall: TWall, width: number, height: number, walls: TWall[]) {
  const { start, end } = wall.line;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const horizontal = start.y === end.y;
  if (
    ![start, end].every(
      (p) =>
        Number.isFinite(p.x) &&
        Number.isFinite(p.y) &&
        p.x >= 0 &&
        p.y >= 0 &&
        p.x <= width &&
        p.y <= height,
    )
  )
    return 'Wall endpoints must be inside the floor.';
  if (length < 0.25 || (!horizontal && start.x !== end.x))
    return 'Draw a horizontal or vertical wall at least 25 cm long.';
  let last = 0;
  for (const opening of wall.openings ?? []) {
    if (
      opening.start < last + 0.05 ||
      opening.end > length - 0.05 ||
      opening.end - opening.start < 0.6 - 1e-6
    )
      return 'Doorways need at least 60 cm of clearance and solid ends.';
    last = opening.end;
  }
  const axis = horizontal ? 'x' : 'y',
    fixed = horizontal ? 'y' : 'x';
  for (const other of walls) {
    if (
      other.id === wall.id ||
      other.line.start[fixed] !== start[fixed] ||
      other.line.end[fixed] !== start[fixed]
    )
      continue;
    if (
      Math.min(
        Math.max(start[axis], end[axis]),
        Math.max(other.line.start[axis], other.line.end[axis]),
      ) >
      Math.max(
        Math.min(start[axis], end[axis]),
        Math.min(other.line.start[axis], other.line.end[axis]),
      ) +
        1e-5
    )
      return 'Two walls occupy the same stretch of floor.';
  }
  return null;
}
