import type { ArtworkPlacement } from '../lib/artwork.ts';
import type { TWall, WallMap } from './types.ts';
import {
  faceCoordinates,
  outerSize,
  placementIssue,
  placementsOverlap,
} from './artworkGeometry.ts';
export type Alignment = 'left' | 'right' | 'top' | 'bottom' | 'centers' | 'middle' | 'distribute';
export function alignPieces(
  pieces: ArtworkPlacement[],
  wall: TWall,
  side: 1 | -1,
  walls: WallMap,
  mode: Alignment,
) {
  const sorted = pieces
    .map((p) => ({ p, ...outerSize(p), ...faceCoordinates(p, wall, side, walls)! }))
    .sort((a, b) => a.center - b.center);
  const left = Math.min(...sorted.map((a) => a.center - a.width / 2)),
    right = Math.max(...sorted.map((a) => a.center + a.width / 2));
  const bottom = Math.min(...sorted.map((a) => a.p.elevation - a.height / 2)),
    top = Math.max(...sorted.map((a) => a.p.elevation + a.height / 2));
  const gap =
    (right - left - sorted.reduce((total, a) => total + a.width, 0)) / (sorted.length - 1);
  let cursor = left;
  return sorted.map(({ p, width, height, center, direction }) => {
    let x = center,
      y = p.elevation;
    if (mode === 'left') x = left + width / 2;
    if (mode === 'right') x = right - width / 2;
    if (mode === 'centers') x = (left + right) / 2;
    if (mode === 'bottom') y = bottom + height / 2;
    if (mode === 'top') y = top - height / 2;
    if (mode === 'middle') y = (bottom + top) / 2;
    if (mode === 'distribute') {
      x = cursor + width / 2;
      cursor += width + gap;
    }
    return { ...p, u: p.u + (x - center) * direction, elevation: y };
  });
}
export function arrangementIssue(
  changed: ArtworkPlacement[],
  all: ArtworkPlacement[],
  walls: WallMap,
  allowOverlap = false,
) {
  if (all.length > 200) return 'A gallery can hold 200 placements.';
  for (const p of changed) {
    const issue = placementIssue(p, walls);
    if (issue) return issue;
    if (
      !allowOverlap &&
      all.some((other) => p.id !== other.id && placementsOverlap(p, other, walls))
    )
      return 'The outer edges overlap another artwork. Allow more space.';
  }
  return null;
}
