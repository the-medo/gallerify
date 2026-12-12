import type { FloorPoint } from '../lib/experience.ts';
import type { Rect } from './floors.ts';
import type { WalkBounds, WalkPosition, WalkSpace } from './walking.ts';

export const finishes = { plaster: '1', clay: '6', slate: '8', glass: null };
export type Curve = FloorPoint & {
  id: string;
  radius: number;
  start: number;
  sweep: number;
  height: number;
  thickness: number;
  finish: keyof typeof finishes;
};
export type Courtyard = Rect & { id: string; floor: number; finish: 'garden' | 'stone' };
export const roofStyles = {
  grid: 'Flat grid',
  ridge: 'Pitched lantern',
  vault: 'Barrel vault',
} as const;
export type Rooflight = Rect & {
  id: string;
  floor: number;
  style: keyof typeof roofStyles;
  frame: string;
  bays: number;
};
export type Architecture = { curves: Curve[]; courtyards: Courtyard[]; rooflights?: Rooflight[] };
export const hasOpenings = (a?: Architecture) => !!(a?.courtyards.length || a?.rooflights?.length);
export const hasArchitecture = (a: Architecture) => !!a.curves.length || hasOpenings(a);

// Plan angles run clockwise from the positive X axis. Use the same centreline for
// map strokes, mesh vertices and conservative, short collision intervals.
export function arcPoints(c: Curve, offset = 0): WalkPosition[] {
  const count = Math.max(
    1,
    Math.min(600, Math.ceil(Math.max(c.sweep / 4, (c.radius * c.sweep * Math.PI) / 180 / 0.1))),
  );
  return Array.from({ length: count + 1 }, (_, i) => {
    const angle = ((c.start + (c.sweep * i) / count) * Math.PI) / 180;
    return {
      x: c.x + (c.radius + offset) * Math.cos(angle),
      z: c.z + (c.radius + offset) * Math.sin(angle),
    };
  });
}
export function curvePath(c: Curve) {
  return arcPoints(c)
    .map((p) => p.x + ',' + p.z)
    .join(' ');
}
function arcBounds(c: Curve, width: number, height: number): WalkBounds[] {
  const points = arcPoints(c);
  const half = c.thickness / 2 + 0.004;
  return points.slice(1).map((b, i) => {
    const a = points[i];
    return {
      minX: Math.min(a.x, b.x) - half - width / 2,
      maxX: Math.max(a.x, b.x) + half - width / 2,
      minZ: Math.min(a.z, b.z) - half - height / 2,
      maxZ: Math.max(a.z, b.z) + half - height / 2,
    };
  });
}
export function addCurves(space: WalkSpace, architecture: Architecture | undefined, floor: number) {
  for (const c of architecture?.curves ?? [])
    if (c.floor === floor) space.obstacles.push(...arcBounds(c, space.width, space.height));
  return space;
}
export function overlaps(a: Rect, b: Rect) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.z < b.z + b.depth && b.z < a.z + a.depth;
}
function touchesCurve(p: WalkPosition, c: Curve, reach: number) {
  const x = p.x - c.x,
    z = p.z - c.z;
  if (Math.abs(Math.hypot(x, z) - c.radius) > reach) return false;
  const angle = ((Math.atan2(z, x) * 180) / Math.PI - c.start + 720) % 360;
  if (angle <= c.sweep) return true;
  return [c.start, c.start + c.sweep].some((deg) => {
    const a = (deg * Math.PI) / 180;
    return Math.hypot(x - c.radius * Math.cos(a), z - c.radius * Math.sin(a)) < reach;
  });
}
export function architectureIssue(
  a: Architecture,
  width: number,
  height: number,
  topFloor: number,
) {
  const lights = a.rooflights ?? [];
  if (lights.length > 24) return 'Use up to 24 rooflights.';
  const all = [...a.curves, ...a.courtyards, ...lights];
  if (
    a.curves.length > 32 ||
    a.courtyards.length > 12 ||
    new Set(all.map((i) => i.id)).size !== all.length
  )
    return 'Use up to 32 curved walls and 12 courtyards.';
  if (
    all.some(
      (p) =>
        !(
          p.x >= 0 &&
          p.z >= 0 &&
          p.x <= width &&
          p.z <= height &&
          Number.isInteger(p.floor) &&
          p.floor >= 0 &&
          p.floor <= topFloor
        ),
    )
  )
    return 'Keep architecture inside the selected floor.';
  for (const [i, c] of a.curves.entries()) {
    if (
      !(
        c.radius >= 0.5 &&
        c.radius <= 10 &&
        c.start >= 0 &&
        c.start <= 360 &&
        c.sweep >= 15 &&
        c.sweep <= 330 &&
        c.thickness >= 0.1 &&
        c.thickness <= 0.5 &&
        c.height >= 1 &&
        c.height <= 2.6
      )
    )
      return 'Use a radius of 0.5–10 m, start of 0–360°, sweep of 15–330°, thickness of 0.1–0.5 m and height of 1–2.6 m.';
    const edge = c.thickness / 2;
    const points = arcPoints(c);
    if (
      a.curves
        .slice(0, i)
        .some(
          (b) =>
            b.floor === c.floor &&
            points.some((p) => touchesCurve(p, b, edge + b.thickness / 2 + 0.01)),
        )
    )
      return 'Move this curve clear of the other curved walls.';
    if (points.some((p) => p.x < edge || p.z < edge || p.x > width - edge || p.z > height - edge))
      return 'Move the curve inward or reduce its radius.';
  }
  for (const [i, r] of lights.entries()) {
    if (r.floor !== topFloor) return 'Rooflights need the top floor.';
    if (
      !(
        r.width >= 0.6 &&
        r.depth >= 0.6 &&
        r.width <= 12 &&
        r.depth <= 12 &&
        Number.isInteger(r.bays) &&
        r.bays >= 1 &&
        r.bays <= 12
      )
    )
      return 'Use dimensions of 0.6–12 m and 1–12 bays.';
    if (r.x < 0.16 || r.z < 0.16 || r.x + r.width > width - 0.16 || r.z + r.depth > height - 0.16)
      return 'Leave at least 16 cm between the rooflight and the building edge.';
    const surround = { x: r.x - 0.16, z: r.z - 0.16, width: r.width + 0.32, depth: r.depth + 0.32 };
    if ([...lights.slice(0, i), ...a.courtyards].some((c) => overlaps(c, surround)))
      return 'Leave 16 cm between rooflights and other roof openings.';
  }
  for (const [i, c] of a.courtyards.entries()) {
    if (c.floor !== topFloor) return 'Courtyards need an open sky. Select the top floor.';
    if (!(c.width >= 1 && c.depth >= 1 && c.x + c.width <= width && c.z + c.depth <= height))
      return 'Keep the courtyard inside the floor and at least 1 m across each way.';
    if (a.courtyards.slice(0, i).some((b) => overlaps(c, b)))
      return 'Leave space between courtyards.';
  }
  return null;
}
