import { furnitureBounds, footprint, rotationOf } from './furnishing.ts';
import {
  bounds,
  floorsOf,
  floorElevations,
  stairPath,
  stairRect,
  STAIR_RUN,
  STAIR_WIDTH,
  eyeAt,
  type Stair,
} from './floors.ts';
import type { ExhibitionScene } from '../lib/publication.ts';
import type { Viewpoint, TourStop } from '../lib/studio.ts';
import type { ArtworkPlacement } from '../lib/artwork.ts';
import { outerSize, wallBasis } from './artworkGeometry.ts';
import {
  canWalkAt,
  moveWalker,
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
function floorNavigation(scene: ExhibitionScene, floor: number, wells: Stair[] = []) {
  const { width, height, stepSize } = scene.dimensions;
  const walls = Object.fromEntries(scene.walls.map((w) => [w.id, w]));
  const space = createWalkSpace(walls, width, height, scene.architecture, floor);
  for (const stair of wells) space.obstacles.push(bounds(stairRect(stair), width, height));
  const entrance = scene.entrance ?? getWalkEntrance(space, stepSize);
  space.obstacles.push(...furnitureBounds(scene, floor));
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
  function viewFor(p: ArtworkPlacement, custom?: Viewpoint, strict = false): Viewpoint | null {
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
    // During layout, require the centered viewing distance. Visitors in
    // older galleries can still use the closer and off-axis fallbacks.
    for (const pos of strict ? candidates.slice(0, 1) : candidates) {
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
  return {
    space,
    entrance,
    valid: start >= 0,
    reachable,
    path,
    viewFor,
    disconnected: open.some((v, i) => !!v && connected[i] < 0),
  };
}
export function anchorKey(scene: ExhibitionScene, p: ArtworkPlacement) {
  const w = floorsOf(scene)
    .flatMap((f) => f.walls)
    .find((w) => w.id === p.wallId);
  return JSON.stringify([w?.line, p.wallId, p.side, p.u, p.elevation, p.width, p.height]);
}

type CameraPoint = WalkPosition & { y?: number };
export function navigation(scene: ExhibitionScene) {
  const floors = floorsOf(scene),
    elevations = floorElevations(floors);
  const stairs = (scene.upperFloors ?? []).map((f) => f.stair);
  const { width, height } = scene.dimensions;
  const flights = stairs.map((s, i) => ({
    ...stairPath(s, width, height),
    axis: s.axis,
    lower: i,
  }));
  const plans = floors.map((floor, i) =>
    floorNavigation(
      { ...scene, ...floor, entrance: i ? flights[i - 1].top : scene.entrance },
      i,
      stairs.slice(Math.max(0, i - 1), i + 1),
    ),
  );
  const connected = [plans[0].valid];
  flights.forEach((f, i) =>
    connected.push(connected[i] && plans[i].reachable(f.bottom) && plans[i + 1].valid),
  );
  const wallFloor = new Map(floors.flatMap((f, i) => f.walls.map((w) => [w.id, i] as const)));
  const levelAt = (p: CameraPoint) => {
    const feet = (p.y ?? EYE_HEIGHT) - EYE_HEIGHT;
    return elevations.reduce(
      (nearest, y, i) => (Math.abs(y - feet) < Math.abs(elevations[nearest] - feet) ? i : nearest),
      0,
    );
  };
  const climbY = (i: number, u: number) =>
    eyeAt(
      elevations[i] + (elevations[i + 1] - elevations[i]) * Math.max(0, Math.min(1, u / STAIR_RUN)),
    );
  function move(p: Required<CameraPoint>, delta: WalkPosition) {
    const level = levelAt(p);
    for (const f of flights) {
      const along = f.axis,
        across = along === 'x' ? 'z' : 'x',
        i = f.lower;
      if (level !== i && level !== i + 1) continue;
      const u = p[along] - f.start[along],
        v = p[across] - f.start[across];
      const next = u + delta[along],
        half = STAIR_WIDTH / 2 - WALKER_RADIUS;
      if (Math.abs(v) > half + 1e-7 || Math.abs(p.y - climbY(i, u)) > 0.08) continue;
      if (Math.max(u, next) < -WALKER_RADIUS || Math.min(u, next) > STAIR_RUN + WALKER_RADIUS)
        continue;
      const target = {
        ...p,
        [along]: f.start[along] + next,
        [across]: f.start[across] + Math.min(half, Math.max(-half, v + delta[across])),
        y: climbY(i, next),
      };
      if (next < -WALKER_RADIUS || next > STAIR_RUN + WALKER_RADIUS) {
        const floor = next < 0 ? i : i + 1;
        if (!canWalkAt(target, plans[floor].space)) return p;
      }
      return target;
    }
    return { ...moveWalker(p, delta, plans[level].space), y: eyeAt(elevations[level]) };
  }
  function path(a: CameraPoint, b: CameraPoint) {
    let level = levelAt(a),
      from: CameraPoint = a;
    const dest = levelAt(b),
      route: Required<CameraPoint>[] = [];
    if (!connected[level] || !connected[dest]) return null;
    // Manual walking can pause midway up a flight. Rejoin the nearest landing.
    for (const f of flights) {
      const across = f.axis === 'x' ? 'z' : 'x',
        u = a[f.axis] - f.start[f.axis];
      if (
        u < -WALKER_RADIUS ||
        u > STAIR_RUN + WALKER_RADIUS ||
        Math.abs(a[across] - f.start[across]) > STAIR_WIDTH / 2 ||
        Math.abs((a.y ?? EYE_HEIGHT) - climbY(f.lower, u)) > 0.08
      )
        continue;
      level = dest <= f.lower ? f.lower : f.lower + 1;
      const end = level === f.lower ? f.start : f.end;
      from = level === f.lower ? f.bottom : f.top;
      route.push({ ...end, y: eyeAt(elevations[level]) }, { ...from, y: eyeAt(elevations[level]) });
      break;
    }
    const walkTo = (target: CameraPoint) => {
      const leg = plans[level].path(from, target);
      if (!leg) return false;
      route.push(...leg.map((p) => ({ ...p, y: eyeAt(elevations[level]) })));
      return true;
    };
    while (level !== dest) {
      const up = level < dest,
        flight = flights[up ? level : level - 1];
      if (!walkTo(up ? flight.bottom : flight.top)) return null;
      route.push({ ...(up ? flight.start : flight.end), y: eyeAt(elevations[level]) });
      level += up ? 1 : -1;
      from = up ? flight.top : flight.bottom;
      route.push(
        { ...(up ? flight.end : flight.start), y: eyeAt(elevations[level]) },
        { ...from, y: eyeAt(elevations[level]) },
      );
    }
    if (!walkTo(b)) return null;
    if (route.length) route[route.length - 1].y = b.y ?? eyeAt(elevations[level]);
    return route;
  }
  function viewFor(p: ArtworkPlacement, custom?: Viewpoint, strict = false) {
    const i = wallFloor.get(p.wallId);
    if (i === undefined || !connected[i]) return null;
    const view = plans[i].viewFor(p, custom && { ...custom, y: custom.y - elevations[i] }, strict);
    return view && { ...view, y: view.y + elevations[i] };
  }
  function workView(id: string, custom?: Viewpoint, strict = false) {
    const wall = scene.placements.find((p) => p.id === id);
    if (wall) return viewFor(wall, custom, strict);
    const item = scene.experience?.objects.find((o) => !o.hidden && o.id === id && o.artworkId);
    if (!item || !connected[item.floor]) return null;
    const plan = plans[item.floor],
      { width, height } = scene.dimensions;
    const target = { x: item.x - width / 2, z: item.z - height / 2 };
    const box = bounds(footprint(item), width, height);
    const sight = {
      ...plan.space,
      obstacles: plan.space.obstacles.filter(
        (b) =>
          b.minX !== box.minX || b.minZ !== box.minZ || b.maxX !== box.maxX || b.maxZ !== box.maxZ,
      ),
    };
    const h =
      (item.lift ?? 0) +
      (item.kind === 'pedestal'
        ? 1.26
        : item.kind === 'vitrine'
        ? 1.1
        : item.kind === 'panel'
        ? 1.22
        : 1) *
        (item.scale ?? 1);
    if (custom) {
      const y = custom.y - elevations[item.floor];
      const dx = custom.x - target.x,
        dz = custom.z - target.z;
      const yaw = Math.atan2(dx, dz);
      const pitch = Math.atan2(h - y, Math.hypot(dx, dz));
      if (
        y < 0.5 ||
        y > 2.2 ||
        Math.cos(yaw - rotationOf(item)) <= 0 ||
        Math.cos(yaw - custom.yaw) < 0.8 ||
        Math.abs(pitch - custom.pitch) > 0.5 ||
        !plan.reachable(custom) ||
        !clearLine(custom, target, sight, 0)
      )
        return null;
      return custom;
    }
    for (const offset of strict ? [0] : [0, 0.45, -0.45, 0.9, -0.9]) {
      const angle = rotationOf(item) + offset;
      const distance = Math.max(1.5, (item.scale ?? 1) * 1.8);
      for (const d of strict ? [distance] : [distance, 1.2, 0.8]) {
        const x = target.x + d * Math.sin(angle),
          z = target.z + d * Math.cos(angle);
        if (plan.reachable({ x, z }) && clearLine({ x, z }, target, sight, 0))
          return {
            x,
            z,
            y: eyeAt(elevations[item.floor]),
            yaw: angle,
            pitch: Math.atan2(h - EYE_HEIGHT, d),
          };
      }
    }
    return null;
  }
  function stopView(stop: TourStop) {
    const p = scene.placements.find((p) => p.id === stop.placementId);
    if (stop.anchor && (!p || stop.anchor !== anchorKey(scene, p))) return null;
    return workView(stop.placementId, stop.view);
  }
  return {
    ...plans[0],
    plans,
    connected,
    flights,
    elevations,
    levelAt,
    move,
    path,
    viewFor,
    workView,
    fullView: (p: ArtworkPlacement) => viewFor(p, undefined, true),
    stopView,
  };
}
