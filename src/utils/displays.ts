import type { ArtworkPlacement } from '../lib/artwork.ts';
import type { ExhibitionScene } from '../lib/publication.ts';
import { outerSize, placementIssue, placementsOverlap, wallBasis } from './artworkGeometry.ts';
import { floorRooms, inRoom, type FloorPlan } from './floors.ts';
import { createWalkSpace, getWalkEntrance, type WalkPosition } from './walking.ts';

export type Display = {
  anchor: ArtworkPlacement;
  kind: 'window' | 'plaque' | 'panel';
  title?: string;
  text?: string;
  quote?: string;
  signature?: string;
  work?: ArtworkPlacement;
};

// Derive the displays from the current walls so a moved artwork always takes priority.
export function wallDisplays(
  scene: ExhibitionScene,
  plan: FloorPlan,
  floor: number,
  labels: boolean,
) {
  const { width, height, stepSize } = scene.dimensions,
    exp = scene.experience;
  const walls = Object.fromEntries(plan.walls.map((w) => [w.id, w]));
  const occupied = scene.placements.filter((p) => walls[p.wallId]);
  const result: Display[] = [];
  function reserve(display: Display) {
    const p = display.anchor;
    if (
      occupied.some((other) => placementsOverlap(p, other, walls, 0.025)) ||
      placementIssue(p, walls)
    )
      return false;
    occupied.push(p);
    result.push(display);
    return true;
  }
  const chapters = exp?.chapters.filter((c) => c.floor === floor) ?? [];
  if (exp && (exp.windows || chapters.length || exp.introduction || exp.signature)) {
    const rooms = floorRooms(width, height, plan.walls, stepSize);
    const spots = plan.walls.flatMap((w) => {
      const { x, z, length } = wallBasis(w);
      const positions = [length / 2];
      for (let u = 0.75; u < length - 0.5; u += 0.8)
        if (Math.abs(u - length / 2) > 0.35) positions.push(u);
      return positions.flatMap((u) =>
        ([1, -1] as const).flatMap((side) => {
          const a = w.line.start.x + u * x,
            b = w.line.start.y + u * z;
          const point = { x: a - z * side * 0.4, z: b + x * side * 0.4 };
          if (point.x < 0 || point.z < 0 || point.x >= width || point.z >= height) return [];
          const border =
            (x !== 0 && (b === 0 || b === height)) || (z !== 0 && (a === 0 || a === width));
          return [
            {
              point,
              border,
              anchor: {
                id: '',
                artworkId: '',
                u,
                side,
                wallId: w.id,
                elevation: 1.4,
                width: 1,
                height: 1.18,
              },
            },
          ];
        }),
      );
    });
    const panel = (
      near: WalkPosition,
      content: Omit<Display, 'kind' | 'anchor'>,
      local: boolean,
    ) => {
      const room = rooms.find((r) => inRoom(r, near));
      const distance = (s: (typeof spots)[number]) =>
        Math.hypot(s.point.x - near.x, s.point.z - near.z);
      spots
        .filter((s) => !local || !room || inRoom(room, s.point))
        .sort((a, b) => distance(a) - distance(b))
        .some(({ anchor }) => reserve({ kind: 'panel', anchor, ...content }));
    };
    if (floor === 0 && (exp.introduction || exp.signature)) {
      const start =
        scene.entrance ??
        getWalkEntrance(createWalkSpace(walls, width, height, scene.architecture, floor), stepSize);
      panel(
        { x: start.x + width / 2, z: start.z + height / 2 },
        { title: exp.artist || 'Welcome', text: exp.introduction, signature: exp.signature },
        false,
      );
    }
    for (const c of chapters)
      panel(c, { title: c.name, text: c.description, quote: c.quote }, true);
    if (exp.windows) {
      const used = new Set<string>();
      for (const { border, anchor } of spots) {
        if (!border || used.has(anchor.wallId)) continue;
        if (
          reserve({
            kind: 'window',
            anchor: { ...anchor, width: 1.38, height: 1.44, elevation: 1.28 },
          })
        )
          used.add(anchor.wallId);
        if (used.size === 3) break;
      }
    }
  }
  if (labels)
    for (const work of scene.placements) {
      if (!walls[work.wallId]) continue;
      const size = outerSize(work);
      for (const [x, y, w = 0.36, h = 0.17] of [
        [0, -size.height / 2 - 0.135],
        [size.width / 2 + 0.24, 0],
        [-size.width / 2 - 0.24, 0],
        [0, size.height / 2 + 0.135],
        [0, -size.height / 2 - 0.065, 0.16, 0.075],
        [0, size.height / 2 + 0.065, 0.16, 0.075],
      ]) {
        const anchor = {
          ...work,
          frame: undefined,
          width: w,
          height: h,
          u: work.u + x * work.side,
          elevation: work.elevation + y,
        };
        if (reserve({ anchor, work, kind: 'plaque' })) break;
      }
    }
  return result;
}
