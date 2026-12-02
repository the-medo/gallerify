import type { GallerySetup } from '../lib/gallery.ts';
import {
  bounds,
  floorsOf,
  MAX_FLOORS,
  perimeter,
  stairFits,
  stairPath,
  stairRect,
  type FloorPlan,
  type Stair,
} from './floors.ts';
import { navigation } from './navigation.ts';
import { createWalkSpace, type WalkSpace } from './walking.ts';
const spaceFor = (plan: FloorPlan, width: number, height: number) =>
  createWalkSpace(Object.fromEntries(plan.walls.map((w) => [w.id, w])), width, height);

export function buildingIssue(scene: GallerySetup) {
  const { width, height } = scene.dimensions;
  if (!scene.upperFloors?.length) return null;
  const plans = floorsOf(scene);
  const stairs = (scene.upperFloors ?? []).map((f) => f.stair);
  const spaces = plans.map((p) => spaceFor(p, width, height));
  for (const [i, stair] of stairs.entries()) {
    if (!stairFits(stair, spaces[i]) || !stairFits(stair, spaces[i + 1]))
      return 'Leave the staircase and both landings clear on each floor.';
    spaces[i + 1].obstacles.push(bounds(stairRect(stair), width, height));
  }
  return null;
}
export function addUpperFloor(scene: GallerySetup): GallerySetup {
  const plans = floorsOf(scene),
    i = plans.length - 1,
    { width, height } = scene.dimensions;
  if (plans.length >= MAX_FLOORS) throw new Error('This gallery has reached four floors.');
  const nav = navigation(scene),
    lower = nav.plans[i];
  const walls = perimeter(width, height),
    plan = { walls, floorTextureId: plans[i].floorTextureId };
  const upper = spaceFor(plan, width, height);
  const clearLower: WalkSpace = { ...lower.space, obstacles: [...lower.space.obstacles] };
  // Keep the arrival point clear even in an empty gallery.
  const entrance = lower.entrance;
  clearLower.obstacles.push({
    minX: entrance.x - 0.25,
    maxX: entrance.x + 0.25,
    minZ: entrance.z - 0.25,
    maxZ: entrance.z + 0.25,
  });
  if (nav.connected[i]) {
    for (let z = 0.25; z < height; z += 0.5)
      for (let x = 0.25; x < width; x += 0.5)
        for (const axis of ['x', 'z'] as const) {
          const stair: Stair = { x, z, axis };
          if (!stairFits(stair, clearLower) || !stairFits(stair, upper)) continue;
          const path = stairPath(stair, width, height);
          if (!lower.reachable(path.bottom)) continue;
          const next = {
            ...scene,
            upperFloors: [...(scene.upperFloors ?? []), { ...plan, stair }],
          };
          const nextNav = navigation(next);
          if (
            nextNav.connected[i + 1] &&
            scene.placements.every((p) => !nav.viewFor(p) || nextNav.viewFor(p))
          )
            return next;
        }
  }
  throw new Error(
    'No clear stair run fits here. Open a strip about 5.2 m long and 1.5 m wide on the top floor.',
  );
}
