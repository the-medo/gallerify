import { addCurves, type Architecture } from './architecture.ts';
import type { WallMap } from './types.ts';
import { solidIntervals, WALL_THICKNESS } from './wallGeometry.ts';

export const EYE_HEIGHT = 1.6;
export const WALK_SPEED = 2.4;
export const WALKER_RADIUS = 0.22;

export type WalkPosition = { x: number; z: number };
export type WalkBounds = { minX: number; maxX: number; minZ: number; maxZ: number };
export type WalkSpace = { width: number; height: number; obstacles: WalkBounds[] };

// Use the rendered wall extents, including junctions and end caps.
export function createWalkSpace(
  walls: WallMap,
  width: number,
  height: number,
  architecture?: Architecture,
  floor = 0,
): WalkSpace {
  const obstacles = Object.values(walls).flatMap((wall) => {
    const { start, end } = wall.line;
    const length = Math.hypot(end.x - start.x, end.y - start.y);
    const dx = (end.x - start.x) / length,
      dz = (end.y - start.y) / length;
    return solidIntervals(wall, walls).map((span) => {
      const mid = (span.start + span.end) / 2,
        half = (span.end - span.start) / 2,
        thickness = (wall.thickness ?? WALL_THICKNESS) / 2;
      const x = start.x + dx * mid - width / 2,
        z = start.y + dz * mid - height / 2;
      const halfX = dx ? half : thickness,
        halfZ = dz ? half : thickness;
      return { minX: x - halfX, maxX: x + halfX, minZ: z - halfZ, maxZ: z + halfZ };
    });
  });
  return addCurves({ width, height, obstacles }, architecture, floor);
}

export function canWalkAt({ x, z }: WalkPosition, space: WalkSpace) {
  if (
    Math.abs(x) > space.width / 2 - WALKER_RADIUS ||
    Math.abs(z) > space.height / 2 - WALKER_RADIUS
  ) {
    return false;
  }
  return space.obstacles.every((wall) => {
    const nearestX = Math.max(wall.minX, Math.min(x, wall.maxX));
    const nearestZ = Math.max(wall.minZ, Math.min(z, wall.maxZ));
    return Math.hypot(x - nearestX, z - nearestZ) >= WALKER_RADIUS;
  });
}

export function getWalkEntrance(space: WalkSpace, stepSize: number): WalkPosition {
  const z = space.height / 2 - Math.min(0.75, stepSize / 2);
  const candidates = [{ x: 0, z }];
  // Generated plans may have a partition at the center of the front row.
  // Choose the closest clear cell in that row, facing into the gallery.
  for (let x = stepSize / 2; x < space.width; x += stepSize) {
    candidates.push({ x: x - space.width / 2, z });
  }
  candidates.sort((a, b) => Math.abs(a.x) - Math.abs(b.x));
  const first = candidates.find((position) => canWalkAt(position, space));
  if (first) return first;
  for (let j = 0.25; j < space.height; j += 0.25)
    for (let i = 0.25; i < space.width; i += 0.25) {
      const point = { x: i - space.width / 2, z: space.height / 2 - j };
      if (canWalkAt(point, space)) return point;
    }
  return { x: 0, z: 0 }; // Callers check clearance before enabling Play.
}

export function moveWalker(
  position: WalkPosition,
  movement: WalkPosition,
  space: WalkSpace,
): WalkPosition {
  // Small steps prevent crossing thin walls even after a slow frame. Resolve
  // axes independently so walking diagonally into a wall slides along it.
  const steps = Math.max(1, Math.ceil(Math.hypot(movement.x, movement.z) / (WALKER_RADIUS / 2)));
  let { x, z } = position;
  for (let step = 0; step < steps; step++) {
    const nextX = x + movement.x / steps;
    if (canWalkAt({ x: nextX, z }, space)) x = nextX;
    const nextZ = z + movement.z / steps;
    if (canWalkAt({ x, z: nextZ }, space)) z = nextZ;
  }
  return { x, z };
}
