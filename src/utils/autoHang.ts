import type { GallerySetup } from '../lib/gallery.ts';
import { artworkDisplaySize, type Artwork, type ArtworkPlacement } from '../lib/artwork.ts';
import {
  wallBasis,
  faceCoordinates,
  hangingSurface,
  placementIssue,
  outerSize,
} from './artworkGeometry.ts';
import { navigation } from './navigation.ts';
export type HangOptions = {
  ids: string[];
  wallIds: string[];
  gap: number;
  elevation: number;
  rearrange: boolean;
};
export function planHanging(
  setup: GallerySetup,
  artworks: Record<string, Artwork>,
  options: HangOptions,
) {
  const walls = Object.fromEntries(setup.walls.map((w) => [w.id, w]));
  const nav = navigation(setup);
  const skipped: { id: string; reason: string }[] = [];
  const placed: ArtworkPlacement[] = [];
  let placements = setup.placements.slice();
  const targetWalls = Object.fromEntries(
    options.wallIds.filter((id) => walls[id]).map((id) => [id, walls[id]]),
  );
  const seen = new Set<string>();
  const faces = Object.values(targetWalls).flatMap((wall) => {
    const span = hangingSurface(wall, targetWalls);
    const point = (u: number) =>
      [wall.line.start.x + span.x * u, wall.line.start.y + span.z * u]
        .map((v) => v.toFixed(4))
        .join(',');
    const ends = [point(span.min), point(span.max)].sort().join('/');
    return ([1, -1] as const).flatMap((side) => {
      const nx = -span.z * side,
        nz = span.x * side,
        key = [ends, nx, nz].join('/');
      if (seen.has(key)) return [];
      seen.add(key);
      if (
        (nx < 0 && wall.line.start.x === 0) ||
        (nz < 0 && wall.line.start.y === 0) ||
        (nx > 0 && wall.line.start.x === setup.dimensions.width) ||
        (nz > 0 && wall.line.start.y === setup.dimensions.height)
      )
        return [];
      return [{ wall, span, side }];
    });
  });
  for (const id of new Set(options.ids)) {
    const art = artworks[id];
    if (!art) continue;
    const original = placements.find((p) => p.artworkId === id);
    if (original && !options.rearrange) {
      skipped.push({ id, reason: 'Already hung.' });
      continue;
    }
    if (!original && placements.length >= 200) {
      skipped.push({ id, reason: 'The gallery has reached 200 placements.' });
      continue;
    }
    const occupied = placements.filter((p) => p !== original);
    let key = id;
    // A library artwork can share a UUID with a placement. Keep proposals repeatable.
    for (let n = 1; occupied.some((p) => p.id === key); n++)
      key = id.slice(0, 24) + n.toString(16).padStart(12, '0');
    const base = original ?? { id: key, artworkId: id, ...artworkDisplaySize(art) };
    let fit: ArtworkPlacement | undefined;
    for (const { wall, span, side } of faces) {
      const candidate = { ...base, wallId: wall.id, side, u: 0, elevation: options.elevation };
      const size = outerSize(candidate),
        min = side === 1 ? span.min : -span.max,
        max = side === 1 ? span.max : -span.min;
      const intervals = occupied
        .flatMap((p) => {
          const coords = faceCoordinates(p, wall, side, walls),
            other = outerSize(p);
          if (
            !coords ||
            Math.abs(candidate.elevation - p.elevation) >=
              (size.height + other.height) / 2 + options.gap
          )
            return [];
          return [
            {
              start: coords.center - other.width / 2 - options.gap,
              end: coords.center + other.width / 2 + options.gap,
            },
          ];
        })
        .sort((a, b) => a.start - b.start);
      let x = min + size.width / 2 + options.gap;
      while (x + size.width / 2 <= max + 1e-8) {
        const hit = intervals.find(
          (i) => x + size.width / 2 > i.start + 1e-7 && x - size.width / 2 < i.end - 1e-7,
        );
        if (hit) {
          x = hit.end + size.width / 2;
          continue;
        }
        candidate.u = x * side;
        if (!placementIssue(candidate, walls) && nav.viewFor(candidate)) {
          // Store the segment underneath the center, including its directed face.
          fit = candidate;
          for (const supporting of Object.values(targetWalls)) {
            const t = wallBasis(supporting),
              dot = t.x * span.x + t.z * span.z;
            if (Math.abs(dot) !== 1) continue;
            const dx = wall.line.start.x + span.x * candidate.u - supporting.line.start.x;
            const dz = wall.line.start.y + span.z * candidate.u - supporting.line.start.y;
            const u = dx * t.x + dz * t.z;
            if (Math.abs(dx * t.z - dz * t.x) < 1e-6 && u >= 0 && u <= t.length) {
              fit = { ...candidate, wallId: supporting.id, u, side: (side * dot) as 1 | -1 };
              break;
            }
          }
          break;
        }
        x += 0.1;
      }
      if (fit) break;
    }
    if (fit) {
      placed.push(fit);
      placements = [...occupied, fit];
    } else
      skipped.push({ id, reason: 'No reachable wall span has enough clear space at this height.' });
  }
  return { placements, placed, skipped };
}
