import type { ArtworkPlacement } from '../lib/artwork.ts';
import { overhead, type Furnishing } from '../lib/experience.ts';
import type { GallerySetup } from '../lib/gallery.ts';
import type { WallMap } from './types.ts';
import {
  faceCoordinates,
  FRAME_MARGIN,
  HANGING_TOP,
  hangingSurface,
  outerSize,
  placementIssue,
  frameLifts,
  liftAbove,
  wallBasis,
} from './artworkGeometry.ts';
import { WALL_THICKNESS } from './wallGeometry.ts';
import { alignItem, alignPiece, moveItem, movePiece, resizePiece } from './directEditing.ts';
import { navigation } from './navigation.ts';
import { footprint, FURNITURE_CLEARANCE } from './furnishing.ts';
import { createWalkSpace } from './walking.ts';
import { clean } from './arrangeObjects.ts';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, hi));
// Project a grab in the picture's own right/up axes. A wall's stored start
// and end may run either way, including at a seam on a straight surface.
export function atGrab(
  p: ArtworkPlacement,
  hit: Pick<ArtworkPlacement, 'wallId' | 'side' | 'u' | 'elevation'>,
  grab: { right: number; up: number },
) {
  return { ...p, ...hit, u: hit.u - grab.right * hit.side, elevation: hit.elevation - grab.up };
}

// Start with the pointer position. When an edge, junction or opening blocks
// the frame, try its nearest supporting edges, never an arbitrary empty wall.
export function fitFrame(p: ArtworkPlacement, walls: WallMap) {
  const wall = walls[p.wallId];
  if (!wall || wall.glass) return;
  const { width, height } = outerSize(p),
    half = width / 2,
    rise = height / 2 + FRAME_MARGIN;
  const t = hangingSurface(wall, walls);
  const low = t.min + half,
    high = t.max - half,
    top = (wall.height ?? HANGING_TOP) - rise;
  if (low > high + 1e-6 || rise > top + 1e-6) return;
  const u = clamp(p.u, low, high),
    elevation = clamp(p.elevation, rise, top);
  const point = { ...p, u, elevation };
  if (!placementIssue(point, walls)) return point;
  const candidates = new Map<string, ArtworkPlacement>();
  function edge(x: number, y = elevation) {
    if (
      x >= low &&
      x <= high &&
      y >= rise &&
      y <= top &&
      Math.abs(x - u) <= width + 0.35 &&
      Math.abs(y - elevation) <= height + 0.35
    )
      candidates.set(x + ',' + y, { ...point, u: x, elevation: y });
  }
  for (const w of Object.values(walls)) {
    const start = w.line.start,
      dir = wallBasis(w);
    const dx = start.x - wall.line.start.x,
      dz = start.y - wall.line.start.y;
    const at = dx * t.x + dz * t.z,
      sign = dir.x * t.x + dir.z * t.z;
    if (!sign) {
      const offset = half + (w.thickness ?? WALL_THICKNESS) / 2 + 0.002;
      edge(at - offset);
      edge(at + offset);
    } else if (Math.abs(dx * t.z - dz * t.x) < 1e-5) {
      const clearance = half + FRAME_MARGIN + 0.001;
      for (const gap of [...(w.openings ?? []), ...(w.windows ?? [])]) {
        edge(at + sign * (gap.start - clearance));
        edge(at + sign * (gap.end + clearance));
      }
      for (const gap of w.windows ?? []) {
        edge(u, gap.sill - rise - 0.001);
        edge(u, gap.top + rise + 0.001);
      }
      edge(at - sign * (half + 0.001));
      edge(at + sign * (dir.length + half + 0.001));
      edge(u, (w.height ?? HANGING_TOP) - rise);
    }
  }
  const score = (a: ArtworkPlacement) => Math.hypot(a.u - u, a.elevation - elevation);
  return [...candidates.values()]
    .sort((a, b) => score(a) - score(b))
    .slice(0, 24)
    .find((a) => !placementIssue(a, walls));
}

export function artworkDrag(setup: GallerySetup, p: ArtworkPlacement, walls: WallMap) {
  // Moving art never changes the walkable area. Build the route grid once.
  const drag = { nav: navigation(setup) };
  const others = setup.placements.filter((q) => q.id !== p.id && walls[q.wallId]);
  const lifts = frameLifts(others, walls);
  const lift = (a: ArtworkPlacement) => liftAbove(a, others, walls, lifts);
  let current = p;
  function accept(a: ArtworkPlacement) {
    const result = movePiece(setup, a, walls, drag);
    if (typeof result === 'string') return result;
    current = a;
    return { piece: a, change: result, lift: lift(a) };
  }
  function move(raw: ArtworkPlacement, snap: boolean) {
    const next = fitFrame(alignPiece(raw, others, walls, snap), walls);
    if (!next) return 'Choose a clear, solid wall face.';
    const result = accept(next);
    if (typeof result !== 'string') return result;
    // Near inside corners the walkable sightline needs a little more room.
    const delta = faceCoordinates(current, walls[next.wallId], next.side, walls);
    const sign = delta
      ? Math.sign(delta.center * next.side - next.u)
      : Math.sign(wallBasis(walls[next.wallId]).length / 2 - next.u);
    for (const n of [0.04, 0.12, 0.25]) {
      const retry = accept({ ...next, u: next.u + sign * n });
      if (typeof retry !== 'string') return retry;
    }
    return result;
  }
  function resize(width: number, snap: boolean) {
    const next = resizePiece(p, width, others, snap);
    const result = accept(next);
    if (typeof result !== 'string' || next.width <= current.width) return result;
    let lo = current.width,
      hi = next.width,
      best = accept(current);
    for (let i = 0; i < 10 && hi - lo > 0.001; i++) {
      const trial = accept(resizePiece(p, (lo + hi) / 2, others, false));
      if (typeof trial === 'string') hi = (lo + hi) / 2;
      else {
        lo = trial.piece.width;
        best = trial;
      }
    }
    return best;
  }
  return { move, resize, lift };
}

type Point = { x: number; z: number };
type Block = { left: number; right: number; back: number; front: number };
const inside = (p: Point, b: Block) =>
  p.x > b.left && p.x < b.right && p.z > b.back && p.z < b.front;

// Inflate static geometry by each moving footprint once per gesture.
// The rest of the drag only tests the group's translation against rectangles.
export function furnitureDrag(
  setup: GallerySetup,
  item: Furnishing,
  walls: WallMap,
  before = setup,
) {
  const { width, height } = setup.dimensions,
    objects = setup.experience!.objects;
  const members = objects.filter(
    (o) =>
      o.id === item.id || (item.groupId && o.groupId === item.groupId && o.floor === item.floor),
  );
  const others = objects.filter((o) => o.floor === item.floor && !members.includes(o) && !o.hidden);
  const space = createWalkSpace(walls, width, height, setup.architecture, item.floor);
  const blocks: Block[] = [];
  let minX = 0,
    maxX = width,
    minZ = 0,
    maxZ = height;
  for (const member of members) {
    const box = footprint(member);
    const x = box.x - item.x,
      z = box.z - item.z;
    minX = Math.max(minX, -x);
    maxX = Math.min(maxX, width - x - box.width);
    minZ = Math.max(minZ, -z);
    maxZ = Math.min(maxZ, height - z - box.depth);
    const gap = FURNITURE_CLEARANCE + 0.0002;
    const block = (left: number, right: number, back: number, front: number) => {
      blocks.push({
        left: left - x - box.width - gap,
        right: right - x + gap,
        back: back - z - box.depth - gap,
        front: front - z + gap,
      });
    };
    for (const w of space.obstacles)
      block(w.minX + width / 2, w.maxX + width / 2, w.minZ + height / 2, w.maxZ + height / 2);
    for (const other of others) {
      if (overhead(other.kind) !== overhead(member.kind)) continue;
      const b = footprint(other);
      block(b.x, b.x + b.width, b.z, b.z + b.depth);
    }
  }
  let last: Point = item;
  function move(x: number, z: number, snap: boolean) {
    const raw = alignItem(item, x, z, setup, snap);
    const at = { x: clamp(raw.x, minX, maxX), z: clamp(raw.z, minZ, maxZ) };
    const blocked = blocks.filter((b) => inside(at, b));
    if (!blocked.length) {
      last = at;
      return { ...item, ...at };
    }
    const options: Point[] = [];
    for (const b of blocked) {
      options.push(
        { x: b.left, z: at.z },
        { x: b.right, z: at.z },
        { x: at.x, z: b.front },
        { x: at.x, z: b.back },
      );
    }
    // A one-frame move into a corner may need clearance on both axes at once.
    if (blocked.length > 1) {
      const closest = (xs: number[], v: number) =>
        [...new Set(xs)].sort((a, b) => Math.abs(a - v) - Math.abs(b - v)).slice(0, 4);
      const xs = closest(
        blocked.flatMap((b) => [b.left, b.right]),
        at.x,
      );
      const zs = closest(
        blocked.flatMap((b) => [b.back, b.front]),
        at.z,
      );
      for (const x of xs) for (const z of zs) options.push({ x, z });
    }
    options.push({ x: last.x, z: at.z }, { x: at.x, z: last.z }, last);
    // Favor the side we approached when two edges are nearly equidistant.
    const score = (a: Point) =>
      Math.hypot(a.x - at.x, a.z - at.z) +
      0.1 * Math.min(1, Math.hypot(a.x - last.x, a.z - last.z));
    const valid = (a: Point) =>
      a.x >= minX && a.x <= maxX && a.z >= minZ && a.z <= maxZ && !blocks.some((b) => inside(a, b));
    const nearest = options.sort((a, b) => score(a) - score(b)).find(valid);
    if (nearest) last = nearest;
    return { ...item, x: clean(last.x), z: clean(last.z) };
  }
  function finish(target: Furnishing, history: Furnishing[]) {
    // Only the final drop needs the expensive stair, tour and route checks.
    const issue = moveItem(setup, target, before);
    if (typeof issue !== 'string') return { piece: target, change: issue };
    const dx = item.x - target.x,
      dz = item.z - target.z;
    const distance = Math.hypot(dx, dz);
    // A fast release may have skipped every intermediate pointer sample.
    // Probe the approach as well as positions actually previewed.
    const options = history.slice();
    for (const d of [0.15, 0.35, 0.6, 1, 1.5, 2]) {
      if (d < distance)
        options.push(move(target.x + (dx * d) / distance, target.z + (dz * d) / distance, false));
    }
    const score = (a: Point) => Math.hypot(target.x - a.x, target.z - a.z);
    const tried = new Set([target.x + ',' + target.z]);
    for (const p of options.sort((a, b) => score(a) - score(b))) {
      const key = p.x + ',' + p.z;
      if (tried.has(key)) continue;
      tried.add(key);
      const change = moveItem(setup, p, before);
      if (typeof change !== 'string') return { piece: p, change, reason: issue };
    }
    return issue;
  }
  return { members, move, finish };
}
