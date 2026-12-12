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

// Only doors break a walking barrier. Window sills and lintels split its visible mesh.
export function wallPanels(wall: TWall, walls: WallMap) {
  const top = wall.height ?? 2.25;
  return solidIntervals(wall, walls).flatMap(({ start, end }) => {
    const panels = [];
    let cursor = start;
    for (const pane of wall.windows ?? []) {
      if (pane.start < start || pane.end > end) continue;
      if (pane.start > cursor) panels.push({ start: cursor, end: pane.start, bottom: -0.25, top });
      panels.push(
        { start: pane.start, end: pane.end, bottom: -0.25, top: pane.sill },
        { start: pane.start, end: pane.end, bottom: pane.top, top },
      );
      cursor = pane.end;
    }
    if (end > cursor) panels.push({ start: cursor, end, bottom: -0.25, top });
    return panels;
  });
}

// A window frame must clear the thickness of any wall joining this segment.
function windowJunctions(wall: TWall, walls: TWall[]) {
  const { start, end } = wall.line;
  const horizontal = start.y === end.y;
  const along = horizontal ? 'x' : 'y',
    across = horizontal ? 'y' : 'x';
  const direction = Math.sign(end[along] - start[along]);
  return walls.flatMap((other) => {
    const { start: a, end: b } = other.line;
    if (
      other.id === wall.id ||
      a[along] !== b[along] ||
      Math.min(a[across], b[across]) > start[across] ||
      Math.max(a[across], b[across]) < start[across]
    )
      return [];
    const u = (a[along] - start[along]) * direction;
    const clearance = (other.thickness ?? WALL_THICKNESS) / 2 + 0.04;
    return [{ start: u - clearance, end: u + clearance }];
  });
}

// Treat existing panes like doors only while looking for unused stretches.
// Round inwards so the suggested measurements retain clearance at both ends.
export function windowGaps(wall: TWall, walls: WallMap) {
  if (wall.glass) return [];
  const { start, end } = wall.line;
  const length = Math.hypot(end.x - start.x, end.y - start.y);
  const openings = [...(wall.openings ?? []), ...(wall.windows ?? [])].sort(
    (a, b) => a.start - b.start,
  );
  let gaps = solidIntervals({ ...wall, openings }, walls).map((span) => ({
    start: Math.max(0, span.start) + 0.1,
    end: Math.min(length, span.end) - 0.1,
  }));
  for (const j of windowJunctions(wall, Object.values(walls))) {
    gaps = gaps.flatMap((g) =>
      j.start >= g.end || j.end <= g.start
        ? [g]
        : [
            { start: g.start, end: j.start },
            { start: j.end, end: g.end },
          ].filter((p) => p.end > p.start),
    );
  }
  return gaps
    .map((g) => ({
      start: Math.ceil(g.start * 100 - 1e-6) / 100,
      end: Math.floor(g.end * 100 + 1e-6) / 100,
    }))
    .filter((g) => g.end - g.start >= 0.3 - 1e-6);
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
  if (wall.windows?.length) {
    if (wall.glass) return 'Remove windows before converting this wall to glass.';
    if (wall.windows.length > 20) return 'Use up to 20 windows per wall.';
    const map = Object.fromEntries(walls.map((w) => [w.id, w]));
    const solids = solidIntervals(wall, map);
    const junctions = windowJunctions(wall, walls);
    let previous = -1;
    for (const pane of wall.windows) {
      if (
        !(
          pane.sill >= 0.1 &&
          pane.top <= (wall.height ?? 2.25) - 0.1 + 1e-6 &&
          pane.top - pane.sill >= 0.3 - 1e-6 &&
          pane.end - pane.start >= 0.3 - 1e-6
        )
      )
        return 'Windows need at least 30 cm each way and 10 cm above and below.';
      if (
        pane.start < previous + 0.1 - 1e-6 ||
        !solids.some(
          (span) =>
            pane.start >= Math.max(0, span.start) + 0.1 - 1e-6 &&
            pane.end <= Math.min(length, span.end) - 0.1 + 1e-6,
        )
      )
        return 'Leave 10 cm between windows, corners and doorways.';
      if (junctions.some((j) => pane.start < j.end && pane.end > j.start))
        return 'Move the window clear of the joining wall.';
      previous = pane.end;
    }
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
