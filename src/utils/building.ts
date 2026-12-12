import { addCurves, architectureIssue, overlaps } from './architecture.ts';
import { rugsIssue } from './interiors.ts';
import { furnishSpace } from './furnishing.ts';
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
  const exp = scene.experience;
  if (
    !scene.architecture &&
    !scene.upperFloors?.length &&
    !exp?.objects.length &&
    !exp?.interiors?.length &&
    !exp?.rugs?.length &&
    !exp?.roomAudio?.length &&
    !exp?.chapters.length
  )
    return null;
  if (
    exp &&
    [
      ...exp.chapters,
      ...(exp.roomAudio ?? []),
      ...exp.objects,
      ...(exp.interiors ?? []),
      ...(exp.rugs ?? []),
    ].some((p) => p.floor > (scene.upperFloors?.length ?? 0) || p.x >= width || p.z >= height)
  )
    return 'Keep room chapters and furniture inside the gallery.';
  if ((exp?.interiors?.length ?? 0) > 480) return 'Use up to 480 room finishes per gallery.';
  if ((exp?.rugs?.length ?? 0) > 64) return 'Use up to 64 rugs per gallery.';
  const plans = floorsOf(scene);
  const stairs = (scene.upperFloors ?? []).map((f) => f.stair);
  if (scene.architecture) {
    const issue = architectureIssue(scene.architecture, width, height, plans.length - 1);
    if (issue) return issue;
    if (
      scene.architecture.courtyards.some(
        (c) => c.floor && overlaps(c, stairRect(stairs[c.floor - 1])),
      )
    )
      return 'Keep the courtyard clear of the stairwell.';
  }
  const spaces = plans.map((p) => spaceFor(p, width, height));
  for (const [i, space] of spaces.entries()) {
    const straight = space.obstacles.slice();
    addCurves(space, scene.architecture, i);
    if (
      space.obstacles
        .slice(straight.length)
        .some((a) =>
          straight.some(
            (b) =>
              a.minX < b.maxX + 0.12 &&
              a.maxX > b.minX - 0.12 &&
              a.minZ < b.maxZ + 0.12 &&
              a.maxZ > b.minZ - 0.12,
          ),
        )
    )
      return 'Leave at least 12 cm between curved walls and straight walls for frames.';
    const issue = rugsIssue(scene, space, i) ?? furnishSpace(scene, space, i);
    if (issue) return issue;
  }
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
  if (scene.architecture?.rooflights?.length)
    throw new Error('Remove the rooflights before adding a floor above them.');
  if (scene.architecture?.courtyards.length)
    throw new Error('Remove the rooftop courtyard before adding a floor above it.');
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
          if (buildingIssue(next)) continue;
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
