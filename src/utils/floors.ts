import type { TWall } from './types.ts';
import type { ExhibitionScene } from '../lib/publication.ts';
import type { WalkBounds, WalkPosition, WalkSpace } from './walking.ts';
import { EYE_HEIGHT, WALKER_RADIUS } from './walking.ts';

export type Rect = { x: number; z: number; width: number; depth: number };
export type RoomFinish = { x: number; z: number; textureId: string };
export type FloorPlan = { walls: TWall[]; floorTextureId: string; roomFinishes?: RoomFinish[] };
export type Stair = { x: number; z: number; axis: 'x' | 'z' };
export type UpperFloor = FloorPlan & { stair: Stair };
export const MAX_FLOORS = 4;
export const STAIR_WIDTH = 1.3;
export const STAIR_RUN = 3.4;
export const LANDING = 0.6;
export const floorName = (index: number) => (index ? 'Floor ' + (index + 1) : 'Ground floor');
export const floorsOf = (
  scene: Pick<ExhibitionScene, 'walls' | 'floorTextureId' | 'roomFinishes' | 'upperFloors'>,
): FloorPlan[] => [
  { walls: scene.walls, floorTextureId: scene.floorTextureId, roomFinishes: scene.roomFinishes },
  ...(scene.upperFloors ?? []),
];
export const ceilingHeight = (plan: FloorPlan) =>
  Math.max(2.6, ...plan.walls.map((w) => w.height ?? 2.25));
export function floorElevations(plans: FloorPlan[]) {
  let y = 0;
  return plans.map((plan) => {
    const base = y;
    y += ceilingHeight(plan) + 0.25;
    return base;
  });
}
export function stairRect(stair: Stair): Rect {
  return {
    x: stair.x,
    z: stair.z,
    width: stair.axis === 'x' ? STAIR_RUN : STAIR_WIDTH,
    depth: stair.axis === 'z' ? STAIR_RUN : STAIR_WIDTH,
  };
}
export function stairPath(stair: Stair, width: number, height: number) {
  const horizontal = stair.axis === 'x';
  const base = {
    x: stair.x - width / 2 + (horizontal ? 0 : STAIR_WIDTH / 2),
    z: stair.z - height / 2 + (horizontal ? STAIR_WIDTH / 2 : 0),
  };
  const at = (u: number) => ({
    x: base.x + (horizontal ? u : 0),
    z: base.z + (horizontal ? 0 : u),
  });
  return { bottom: at(-LANDING), start: at(0), end: at(STAIR_RUN), top: at(STAIR_RUN + LANDING) };
}
export function bounds(rect: Rect, width: number, height: number): WalkBounds {
  return {
    minX: rect.x - width / 2,
    maxX: rect.x + rect.width - width / 2,
    minZ: rect.z - height / 2,
    maxZ: rect.z + rect.depth - height / 2,
  };
}
export function stairFits(stair: Stair, space: WalkSpace) {
  const b = bounds(stairRect(stair), space.width, space.height);
  const x = stair.axis === 'x' ? LANDING + WALKER_RADIUS : 0.08;
  const z = stair.axis === 'z' ? LANDING + WALKER_RADIUS : 0.08;
  return (
    b.minX - x >= -space.width / 2 &&
    b.maxX + x <= space.width / 2 &&
    b.minZ - z >= -space.height / 2 &&
    b.maxZ + z <= space.height / 2 &&
    !space.obstacles.some(
      (w) =>
        w.maxX > b.minX - x && w.minX < b.maxX + x && w.maxZ > b.minZ - z && w.minZ < b.maxZ + z,
    )
  );
}
export function perimeter(width: number, height: number): TWall[] {
  const points = [
    { x: 0, y: 0 },
    { x: width, y: 0 },
    { x: width, y: height },
    { x: 0, y: height },
  ];
  return points.map((start, i) => ({
    id: crypto.randomUUID(),
    line: { start, end: points[(i + 1) % 4] },
    textureId: '1',
    doors: false,
  }));
}
export const contains = (r: Rect, p: WalkPosition) =>
  p.x >= r.x && p.x < r.x + r.width && p.z >= r.z && p.z < r.z + r.depth;

export type FloorRoom = { areas: Rect[]; label: WalkPosition };
const roomFrom = (areas: Rect[]): FloorRoom => {
  const r = areas.reduce((a, b) => (a.width * a.depth >= b.width * b.depth ? a : b));
  return { areas, label: { x: r.x + r.width / 2, z: r.z + r.depth / 2 } };
};
export const inRoom = (room: FloorRoom, p: WalkPosition) =>
  room.areas.some((rect) => contains(rect, p));

// Walls define finish boundaries through doorways. Bridge short gaps between
// collinear partitions too, as presets model their doors with missing segments.
export function floorRooms(
  width: number,
  height: number,
  walls: TWall[],
  doorWidth: number,
): FloorRoom[] {
  const vertical = new Map<number, [number, number][]>(),
    horizontal = new Map<number, [number, number][]>();
  for (const {
    line: { start, end },
  } of walls) {
    const v = start.x === end.x,
      lines = v ? vertical : horizontal;
    const at = v ? start.x : start.y,
      a = v ? start.y : start.x,
      b = v ? end.y : end.x;
    const ranges = lines.get(at) ?? [];
    ranges.push([Math.min(a, b), Math.max(a, b)]);
    lines.set(at, ranges);
  }
  const xs = new Set([0, width]),
    zs = new Set([0, height]);
  function boundaries(
    lines: Map<number, [number, number][]>,
    fixed: Set<number>,
    varying: Set<number>,
  ) {
    for (const [at, ranges] of lines) {
      fixed.add(at);
      ranges.sort((a, b) => a[0] - b[0]);
      const merged: [number, number][] = [];
      for (const range of ranges) {
        const last = merged[merged.length - 1];
        if (last && range[0] - last[1] <= doorWidth + 0.00001)
          last[1] = Math.max(last[1], range[1]);
        else merged.push([...range]);
      }
      for (const [a, b] of merged) {
        varying.add(a);
        varying.add(b);
      }
      lines.set(at, merged);
    }
  }
  boundaries(vertical, xs, zs);
  boundaries(horizontal, zs, xs);
  const x = [...xs].sort((a, b) => a - b),
    z = [...zs].sort((a, b) => a - b);
  const cols = x.length - 1,
    rows = z.length - 1;
  const labels = new Int32Array(cols * rows);
  const blocked = (lines: Map<number, [number, number][]>, at: number, mid: number) =>
    lines.get(at)?.some(([a, b]) => mid > a && mid < b);
  let count = 0;
  for (let cell = 0; cell < labels.length; cell++) {
    if (labels[cell]) continue;
    const queue = [cell];
    labels[cell] = ++count;
    for (let n = 0; n < queue.length; n++) {
      const k = queue[n],
        c = k % cols,
        r = Math.floor(k / cols),
        cx = (x[c] + x[c + 1]) / 2,
        cz = (z[r] + z[r + 1]) / 2;
      const visit = (j: number) => {
        if (!labels[j]) {
          labels[j] = count;
          queue.push(j);
        }
      };
      if (c > 0 && !blocked(vertical, x[c], cz)) visit(k - 1);
      if (c + 1 < cols && !blocked(vertical, x[c + 1], cz)) visit(k + 1);
      if (r > 0 && !blocked(horizontal, z[r], cx)) visit(k - cols);
      if (r + 1 < rows && !blocked(horizontal, z[r + 1], cx)) visit(k + cols);
    }
  }
  // An open plan with deep display bays still has useful finish regions.
  if (count === 1)
    return openBays({ x: 0, z: 0, width, depth: height }, walls).map((r) => roomFrom([r]));
  const areas: Rect[][] = Array.from({ length: count }, () => []);
  let previous = new Map<string, Rect>();
  for (let r = 0; r < rows; r++) {
    const current = new Map<string, Rect>();
    for (let c = 0; c < cols; ) {
      const start = c,
        id = labels[r * cols + c];
      while (++c < cols && labels[r * cols + c] === id) {
        /* contiguous row */
      }
      const key = [id, start, c].join(',');
      const rect = previous.get(key) ?? { x: x[start], z: z[r], width: x[c] - x[start], depth: 0 };
      if (!previous.has(key)) areas[id - 1].push(rect);
      rect.depth = z[r + 1] - rect.z;
      current.set(key, rect);
    }
    previous = current;
  }
  return areas.map(roomFrom);
}
function openBays(r: Rect, walls: TWall[]): Rect[] {
  const cuts = new Map<string, { axis: 'x' | 'z'; at: number; coverage: number }>();
  for (const w of walls) {
    const { start, end } = w.line;
    const vertical = start.x === end.x;
    const axis = vertical ? 'x' : 'z',
      at = vertical ? start.x : start.y;
    if (at <= r[axis] || at >= r[axis] + (vertical ? r.width : r.depth)) continue;
    const a = vertical ? start.y : start.x,
      b = vertical ? end.y : end.x;
    const low = vertical ? r.z : r.x,
      span = vertical ? r.depth : r.width;
    const overlap = Math.min(low + span, Math.max(a, b)) - Math.max(low, Math.min(a, b));
    if (overlap <= 0) continue;
    const key = axis + at;
    const cut = cuts.get(key) ?? { axis, at, coverage: 0 };
    cut.coverage += overlap / span;
    cuts.set(key, cut);
  }
  const cut = [...cuts.values()]
    .filter((c) => c.coverage >= 0.45)
    .sort((a, b) => b.coverage - a.coverage || a.at - b.at || a.axis.localeCompare(b.axis))[0];
  if (!cut) return [r];
  const { axis, at } = cut,
    size = axis === 'x' ? 'width' : 'depth';
  return [
    ...openBays({ ...r, [size]: at - r[axis] }, walls),
    ...openBays({ ...r, [axis]: at, [size]: r[axis] + r[size] - at }, walls),
  ];
}
export function roomMaterial(
  plan: Pick<FloorPlan, 'floorTextureId' | 'roomFinishes'>,
  room: FloorRoom,
) {
  return (
    plan.roomFinishes
      ?.slice()
      .reverse()
      .find((f) => inRoom(room, f))?.textureId ?? plan.floorTextureId
  );
}
export function subtractRect(r: Rect, cut?: Rect): Rect[] {
  if (!cut) return [r];
  const x = Math.max(r.x, cut.x),
    z = Math.max(r.z, cut.z);
  const right = Math.min(r.x + r.width, cut.x + cut.width),
    bottom = Math.min(r.z + r.depth, cut.z + cut.depth);
  if (right <= x || bottom <= z) return [r];
  return [
    { ...r, depth: z - r.z },
    { ...r, z: bottom, depth: r.z + r.depth - bottom },
    { x: r.x, z, width: x - r.x, depth: bottom - z },
    { x: right, z, width: r.x + r.width - right, depth: bottom - z },
  ].filter((piece) => piece.width > 0 && piece.depth > 0);
}
export function cutCourtyards(
  rect: Rect,
  scene: Pick<ExhibitionScene, 'architecture'>,
  floor: number,
) {
  let pieces = [rect];
  for (const court of scene.architecture?.courtyards ?? [])
    if (court.floor === floor) pieces = pieces.flatMap((r) => subtractRect(r, court));
  return pieces;
}
export function ceilingPanels(scene: ExhibitionScene, floor: number) {
  const { width, height } = scene.dimensions;
  const stair = scene.upperFloors?.[floor]?.stair;
  let pieces = subtractRect(
    { x: 0, z: 0, width, depth: height },
    stair && stairRect(stair),
  ).flatMap((r) => cutCourtyards(r, scene, floor));
  for (const r of scene.architecture?.rooflights ?? [])
    if (r.floor === floor) pieces = pieces.flatMap((p) => subtractRect(p, r));
  return pieces;
}
export const eyeAt = (elevation: number) => elevation + EYE_HEIGHT;
