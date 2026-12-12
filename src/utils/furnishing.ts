import { overhead, type Furnishing } from '../lib/experience.ts';
import { models } from '../lib/models.ts';
import type { ExhibitionScene } from '../lib/publication.ts';
import { bounds, ceilingHeight, floorsOf, stairRect, type Rect } from './floors.ts';
import { createWalkSpace, type WalkSpace, type WalkBounds, type WalkPosition } from './walking.ts';

export const degreesOf = (o: Furnishing) =>
  o.angle ?? (Number(o.rotated) + 2 * Number(!!o.flipped)) * 90;
export const rotationOf = (o: Furnishing) => (degreesOf(o) * Math.PI) / 180;
export const pivotY = (item: Furnishing) =>
  item.kind === 'uplight' ? 0.24 : -0.273 - (item.lamp?.drop ?? 0);
export const modelHeight = (o: Furnishing) =>
  o.kind === 'pedestal' && (o.artworkId || o.modelId) ? 1.59 : models[o.kind].size[2];
export const topOf = (o: Furnishing) => (o.lift ?? 0) + modelHeight(o) * (o.scale ?? 1);
export const maxDrop = (o: Furnishing, top: number) =>
  Math.max(0, Math.floor((top - 1.95 - modelHeight(o) + 1e-6) * 100) / 100);
// Target the typical centre of a hung artwork, 1.5 m from the floor.
export function aimHeight(scene: ExhibitionScene, item: Furnishing) {
  const origin =
    (overhead(item.kind) ? ceilingHeight(floorsOf(scene)[item.floor]) : item.lift ?? 0) +
    pivotY(item);
  return Math.abs(origin - 1.5);
}
export function aimAt(item: Furnishing, height: number, point: WalkPosition) {
  const dx = point.x - item.x,
    dz = point.z - item.z;
  const distance = Math.hypot(dx, dz);
  const yaw = (Math.round(((Math.atan2(dx, -dz) + rotationOf(item)) * 180) / Math.PI) + 360) % 360;
  const tilt = Math.min(80, Math.round((Math.atan2(distance, height) * 180) / Math.PI));
  return { yaw, tilt };
}
export function shape(o: Furnishing) {
  const [a, b] = models[o.kind].size,
    scale = o.scale ?? 1;
  const cos = Math.cos(rotationOf(o)),
    sin = Math.sin(rotationOf(o));
  return [
    [-a, -b],
    [a, -b],
    [a, b],
    [-a, b],
  ].map(([x, z]) => ({
    x: o.x + ((x * cos + z * sin) * scale) / 2,
    z: o.z + ((z * cos - x * sin) * scale) / 2,
  }));
}
export const outline = (o: Furnishing) =>
  shape(o)
    .map((p) => p.x + ',' + p.z)
    .join(' ');
export function footprint(o: Furnishing): Rect {
  const [a, b] = models[o.kind].size,
    scale = o.scale ?? 1;
  const cos = Math.abs(Math.cos(rotationOf(o))),
    sin = Math.abs(Math.sin(rotationOf(o)));
  const width = +(scale * (a * cos + b * sin)).toFixed(8),
    depth = +(scale * (a * sin + b * cos)).toFixed(8);
  return { x: o.x - width / 2, z: o.z - depth / 2, width, depth };
}
function itemBounds(scene: ExhibitionScene, floor: number, accept: (o: Furnishing) => boolean) {
  const { width, height } = scene.dimensions;
  return (scene.experience?.objects ?? [])
    .filter((o) => o.floor === floor && accept(o))
    .map((o) => bounds(footprint(o), width, height));
}
export function furnitureBounds(scene: ExhibitionScene, floor: number) {
  return itemBounds(scene, floor, (o) => !o.hidden && !overhead(o.kind));
}

const hanging = (o: Furnishing) => overhead(o.kind);
// Only the light above a piece affects its headroom.
function belowFixture(piece: Furnishing, light: Furnishing, ceiling: number) {
  const clearance = Math.max(0.6, modelHeight(light) + (light.lamp?.drop ?? 0) + 0.05);
  return topOf(piece) <= ceiling - clearance + 1e-6;
}
function ceilingSpace(scene: ExhibitionScene, floor: number, space: WalkSpace, light: Furnishing) {
  const ceiling = ceilingHeight(floorsOf(scene)[floor]);
  const { width, height } = space;
  const openings: Rect[] = [
    ...(scene.architecture?.courtyards ?? []),
    ...(scene.architecture?.rooflights ?? []),
  ].filter((c) => c.floor === floor);
  for (const i of [floor - 1, floor]) {
    const stair = scene.upperFloors?.[i]?.stair;
    if (stair) openings.push(stairRect(stair));
  }
  return {
    width,
    height,
    obstacles: [
      ...space.obstacles,
      ...openings.map((r) => bounds(r, width, height)),
      ...itemBounds(scene, floor, (o) => !hanging(o) && !belowFixture(o, light, ceiling)),
    ],
  };
}
export function furnishSpace(scene: ExhibitionScene, space: WalkSpace, floor: number) {
  const top = ceilingHeight(floorsOf(scene)[floor]);
  for (const item of scene.experience?.objects ?? []) {
    if (item.floor !== floor) continue;
    if (overhead(item.kind)) {
      if ((item.lamp?.drop ?? 0) > maxDrop(item, top))
        return 'Keep at least 1.95 m of headroom under ceiling fixtures.';
    } else if (item.kind !== 'column' && topOf(item) > top + 0.00001)
      return 'Lower this piece or reduce its scale to fit under the ceiling.';
  }
  const rooflights = scene.architecture?.rooflights?.filter((r) => r.floor === floor);
  if (rooflights?.length) {
    const stair = scene.upperFloors?.[floor - 1]?.stair;
    const ceiling = {
      ...space,
      obstacles: [
        ...space.obstacles,
        ...itemBounds(scene, floor, (o) => !hanging(o) && topOf(o) > top - 0.08),
      ],
    };
    if (stair) ceiling.obstacles.push(bounds(stairRect(stair), space.width, space.height));
    for (const r of rooflights)
      if (!fits(ceiling, bounds(r, space.width, space.height)))
        return 'Move the rooflight clear of walls, stairs and full-height objects.';
  }
  const fixtures: WalkBounds[] = [];
  for (const light of scene.experience?.objects ?? []) {
    if (light.floor !== floor || !hanging(light)) continue;
    const ceiling = ceilingSpace(scene, floor, space, light);
    ceiling.obstacles.push(...fixtures);
    const box = bounds(footprint(light), space.width, space.height);
    if (!fits(ceiling, box))
      return 'Keep ceiling lights clear of walls, stairs, courtyards, rooflights, tall objects and other fixtures.';
    fixtures.push(box);
  }
  for (const box of furnitureBounds(scene, floor)) {
    if (!fits(space, box)) return 'Leave space between furniture, walls and the edge of the floor.';
    space.obstacles.push(box);
  }
  return null;
}

export const FURNITURE_CLEARANCE = 0.08;
function fits(space: WalkSpace, box: WalkBounds) {
  return (
    box.minX >= -space.width / 2 &&
    box.minZ >= -space.height / 2 &&
    box.maxX <= space.width / 2 &&
    box.maxZ <= space.height / 2 &&
    !space.obstacles.some(
      (w) =>
        box.minX < w.maxX + FURNITURE_CLEARANCE &&
        box.maxX > w.minX - FURNITURE_CLEARANCE &&
        box.minZ < w.maxZ + FURNITURE_CLEARANCE &&
        box.maxZ > w.minZ - FURNITURE_CLEARANCE,
    )
  );
}

// Search outwards from the middle, keeping door and stair landings clear.
export function suggestPosition(
  space: WalkSpace,
  scene: ExhibitionScene,
  item: Furnishing,
  landings: WalkPosition[],
) {
  const { width, height } = space;
  const { floor } = item;
  const top = ceilingHeight(floorsOf(scene)[floor]);
  const lights = itemBounds(
    scene,
    floor,
    (o) => hanging(o) && (hanging(item) || !belowFixture(item, o, top)),
  );
  if (hanging(item)) {
    const plan = floorsOf(scene)[floor];
    const walls = Object.fromEntries(plan.walls.map((w) => [w.id, w]));
    space = ceilingSpace(
      scene,
      floor,
      createWalkSpace(walls, width, height, scene.architecture, floor),
      item,
    );
    landings = [];
  }
  const obstacles = [
    ...space.obstacles,
    ...lights,
    ...landings.map((p) => ({
      minX: p.x - 0.3,
      maxX: p.x + 0.3,
      minZ: p.z - 0.3,
      maxZ: p.z + 0.3,
    })),
  ];
  const points = [];
  for (let dx = -Math.floor(width); dx <= width; dx++)
    for (let dz = -Math.floor(height); dz <= height; dz++)
      points.push({
        x: Math.round((width + dx) * 10) / 20,
        z: Math.round((height + dz) * 10) / 20,
      });
  const score = (p: WalkPosition) => Math.hypot(p.x - width / 2, p.z - height / 2);
  return points
    .sort((a, b) => score(a) - score(b))
    .find((p) => {
      const box = bounds(footprint({ ...item, ...p }), width, height);
      return fits({ ...space, obstacles }, box);
    });
}
