import type { ExhibitionScene } from '../lib/publication.ts';
import type { Viewpoint, TourStop } from '../lib/studio.ts';
import type { ArtworkPlacement } from '../lib/artwork.ts';
import { outerSize, wallBasis } from './artworkGeometry.ts';
import {
  canWalkAt,
  createWalkSpace,
  getWalkEntrance,
  EYE_HEIGHT,
  WALKER_RADIUS,
  type WalkPosition,
  type WalkSpace,
} from './walking.ts';

export function clearLine(
  a: WalkPosition,
  b: WalkPosition,
  space: WalkSpace,
  margin = WALKER_RADIUS,
) {
  // Intersect the segment with wall rectangles expanded by the camera clearance.
  return !space.obstacles.some((w) => {
    let low = 0,
      high = 1;
    for (const [from, delta, min, max] of [
      [a.x, b.x - a.x, w.minX - margin, w.maxX + margin],
      [a.z, b.z - a.z, w.minZ - margin, w.maxZ + margin],
    ]) {
      if (Math.abs(delta) < 1e-8) {
        if (from < min || from > max) return false;
        continue;
      }
      const t = (min - from) / delta,
        u = (max - from) / delta;
      low = Math.max(low, Math.min(t, u));
      high = Math.min(high, Math.max(t, u));
      if (low > high) return false;
    }
    return true;
  });
}
export function navigation(scene: ExhibitionScene) {
  const { width, height, stepSize } = scene.dimensions;
  const walls = Object.fromEntries(scene.walls.map((w) => [w.id, w]));
  const space = createWalkSpace(walls, width, height);
  const entrance = scene.entrance ?? getWalkEntrance(space, stepSize);
  const step = 0.25,
    cols = Math.floor(width / step),
    rows = Math.floor(height / step);
  const open = new Uint8Array(cols * rows).fill(1);
  const point = (i: number) => ({
    x: ((i % cols) + 0.5) * step - width / 2,
    z: (Math.floor(i / cols) + 0.5) * step - height / 2,
  });
  const near = (p: WalkPosition) => [
    Math.floor((p.x + width / 2) / step),
    Math.floor((p.z + height / 2) / step),
  ];
  // Rasterize obstacles once, then flood only clear cells.
  for (const w of space.obstacles) {
    const [x0, z0] = near({ x: w.minX - WALKER_RADIUS, z: w.minZ - WALKER_RADIUS }),
      [x1, z1] = near({ x: w.maxX + WALKER_RADIUS, z: w.maxZ + WALKER_RADIUS });
    for (let z = Math.max(0, z0); z <= Math.min(rows - 1, z1); z++)
      for (let x = Math.max(0, x0); x <= Math.min(cols - 1, x1); x++) {
        const i = z * cols + x,
          p = point(i);
        if (
          p.x >= w.minX - WALKER_RADIUS &&
          p.x <= w.maxX + WALKER_RADIUS &&
          p.z >= w.minZ - WALKER_RADIUS &&
          p.z <= w.maxZ + WALKER_RADIUS
        )
          open[i] = 0;
      }
  }
  for (let i = 0; i < open.length; i++) {
    const p = point(i);
    if (Math.abs(p.x) > width / 2 - WALKER_RADIUS || Math.abs(p.z) > height / 2 - WALKER_RADIUS)
      open[i] = 0;
  }
  const cell = (p: WalkPosition) => {
    if (!canWalkAt(p, space)) return -1;
    const [x, z] = near(p);
    for (const d of [0, 1, 2])
      for (let j = Math.max(0, z - d); j <= Math.min(rows - 1, z + d); j++)
        for (let i = Math.max(0, x - d); i <= Math.min(cols - 1, x + d); i++) {
          const k = j * cols + i;
          if (open[k] && clearLine(p, point(k), space)) return k;
        }
    return -1;
  };
  function flood(start: number, end = -1) {
    const parent = new Int32Array(open.length).fill(-1);
    if (start < 0) return parent;
    const queue = [start];
    parent[start] = start;
    for (let j = 0; j < queue.length; j++) {
      const i = queue[j];
      if (i === end) break;
      for (const k of [
        i - cols,
        i + cols,
        ...(i % cols === 0 ? [] : [i - 1]),
        ...(i % cols === cols - 1 ? [] : [i + 1]),
      ]) {
        if (!open[k] || parent[k] !== -1) continue;
        parent[k] = i;
        queue.push(k);
      }
    }
    return parent;
  }
  const start = cell(entrance),
    connected = flood(start);
  const reachable = (p: WalkPosition) => {
    const c = cell(p);
    return c >= 0 && connected[c] >= 0;
  };
  function path(a: WalkPosition, b: WalkPosition): WalkPosition[] | null {
    if (!reachable(a) || !reachable(b)) return null;
    if (clearLine(a, b, space)) return [b];
    const from = cell(a),
      to = cell(b),
      parents = flood(from, to),
      list = [b];
    for (let i = to; i !== from; i = parents[i]) {
      if (i < 0) return null;
      list.push(point(i));
    }
    list.push(point(from));
    list.reverse();
    const reduced: WalkPosition[] = [];
    let current = a;
    for (let i = 0; i < list.length; i++) {
      while (i + 1 < list.length && clearLine(current, list[i + 1], space)) i++;
      reduced.push(list[i]);
      current = list[i];
    }
    return reduced;
  }
  function viewFor(p: ArtworkPlacement, custom?: Viewpoint): Viewpoint | null {
    const wall = walls[p.wallId];
    if (!wall) return null;
    const t = wallBasis(wall),
      nx = -t.z * p.side,
      nz = t.x * p.side;
    const x = wall.line.start.x + t.x * p.u - width / 2,
      z = wall.line.start.y + t.z * p.u - height / 2;
    const offset = (wall.thickness ?? 0.25) / 2 + 0.025;
    const target = { x: x + nx * offset, z: z + nz * offset };
    const size = outerSize(p);
    const edges = [-1, 0, 1].map((sign) => ({
      x: target.x + (sign * t.x * size.width) / 2,
      z: target.z + (sign * t.z * size.width) / 2,
    }));
    if (custom && (custom.y < 0.5 || custom.y > 2.2)) return null;
    const distances = [Math.max(1.4, Math.max(size.width, size.height) * 1.25), 1.2, 0.85, 0.55];
    const candidates = custom
      ? [custom]
      : [0, -0.45, 0.45, -0.85, 0.85].flatMap((lateral) =>
          distances.map((d) => ({
            x: x + nx * d + t.x * d * lateral,
            z: z + nz * d + t.z * d * lateral,
            y: EYE_HEIGHT,
          })),
        );
    for (const pos of candidates) {
      const dx = target.x - pos.x,
        dz = target.z - pos.z;
      if (
        dx * nx + dz * nz >= 0 ||
        !reachable(pos) ||
        !edges.every((edge) => clearLine(pos, edge, space, 0))
      )
        continue;
      const yaw = Math.atan2(-dx, -dz),
        pitch = Math.atan2(p.elevation - pos.y, Math.hypot(dx, dz));
      if (custom && (Math.cos(custom.yaw - yaw) < 0.8 || Math.abs(custom.pitch - pitch) > 0.5))
        return null;
      return custom ?? { ...pos, yaw, pitch };
    }
    return null;
  }
  function stopView(stop: TourStop) {
    const p = scene.placements.find((p) => p.id === stop.placementId);
    if (!p || (stop.anchor && stop.anchor !== anchorKey(scene, p))) return null;
    return viewFor(p, stop.view);
  }
  return {
    space,
    entrance,
    valid: start >= 0,
    reachable,
    path,
    viewFor,
    stopView,
    disconnected: open.some((v, i) => !!v && connected[i] < 0),
  };
}
export function anchorKey(scene: ExhibitionScene, p: ArtworkPlacement) {
  const w = scene.walls.find((w) => w.id === p.wallId);
  return JSON.stringify([w?.line, p.wallId, p.side, p.u, p.elevation, p.width, p.height]);
}
