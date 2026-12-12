import type { GallerySetup } from '../lib/gallery.ts';
import { artworkDisplaySize, type Artwork, type ArtworkPlacement } from '../lib/artwork.ts';
import {
  wallBasis,
  HANGING_TOP,
  faceCoordinates,
  hangingSurface,
  placementIssue,
  outerSize,
} from './artworkGeometry.ts';
import { floorsOf } from './floors.ts';
import { navigation } from './navigation.ts';
export type HangOptions = {
  style?: 'row' | 'salon';
  floor?: number;
  frame?: ArtworkPlacement['frame'];
  stagger?: boolean;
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
  const walls = Object.fromEntries(floorsOf(setup)[options.floor ?? 0].walls.map((w) => [w.id, w]));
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
  // Prefer an uninterrupted focal area when the curator leaves several faces available.
  const firstArt = options.ids.map((id) => artworks[id]).find(Boolean);
  if (options.style === 'salon' && firstArt) {
    const base = { id: firstArt.id, artworkId: firstArt.id, ...artworkDisplaySize(firstArt) };
    const rank = new Map(
      faces.map((face) => {
        const p = {
          ...base,
          wallId: face.wall.id,
          side: face.side,
          u: (face.span.min + face.span.max) / 2,
          elevation: options.elevation,
        };
        return [face, Number(!placementIssue(p, walls) && !!nav.viewFor(p))];
      }),
    );
    faces.sort((a, b) => rank.get(b)! - rank.get(a)!);
  }
  const eligible = options.ids.filter(
    (id) => artworks[id] && (options.rearrange || !placements.some((p) => p.artworkId === id)),
  );
  const heightsById = new Map(
    eligible.map((id) => {
      const current = placements.find((p) => p.artworkId === id);
      const size = artworkDisplaySize(artworks[id]);
      const f = options.frame;
      return [
        id,
        current ? outerSize(current).height : size.height + (f ? 2 * (f.mount + f.thickness) : 0),
      ];
    }),
  );
  for (const id of new Set(options.ids)) {
    const art = artworks[id];
    if (!art) {
      skipped.push({ id, reason: 'Artwork unavailable.' });
      continue;
    }
    const original =
      placements.find((p) => p.artworkId === id && walls[p.wallId]) ??
      placements.find((p) => p.artworkId === id);
    if (original && !options.rearrange) {
      skipped.push({ id, reason: 'Already hung.' });
      continue;
    }
    if (!original && placements.length >= 200) {
      skipped.push({ id, reason: 'The gallery has reached 200 placements.' });
      continue;
    }
    if (original && !walls[original.wallId]) {
      skipped.push({ id, reason: 'Already hung on another floor.' });
      continue;
    }
    const occupied = placements.filter((p) => p !== original);
    let key = id;
    // A library artwork can share a UUID with a placement. Keep proposals repeatable.
    for (let n = 1; occupied.some((p) => p.id === key); n++)
      key = id.slice(0, 24) + n.toString(16).padStart(12, '0');
    const base = original ?? {
      id: key,
      artworkId: id,
      ...artworkDisplaySize(art),
      frame: options.frame,
    };
    const elevation =
      options.elevation + (options.stagger ? [0, 0.14, -0.12][placed.length % 3] : 0);
    let fit: ArtworkPlacement | undefined;
    for (const { wall, span, side } of faces) {
      const candidate = { ...base, wallId: wall.id, side, u: 0, elevation };
      const size = outerSize(candidate),
        min = side === 1 ? span.min : -span.max,
        max = side === 1 ? span.max : -span.min;
      if (size.width > max - min || size.height > (wall.height ?? HANGING_TOP) - 0.08) continue;
      const neighbors = occupied.flatMap((p) => {
        const coords = faceCoordinates(p, wall, side, walls);
        return coords ? [{ p, center: coords.center, ...outerSize(p) }] : [];
      });
      const valid = (x: number, y: number) => {
        candidate.u = x * side;
        candidate.elevation = y;
        return (
          !neighbors.some(
            (n) =>
              Math.abs(x - n.center) < (size.width + n.width) / 2 + options.gap - 1e-5 &&
              Math.abs(y - n.p.elevation) < (size.height + n.height) / 2 + options.gap - 1e-5,
          ) &&
          !placementIssue(candidate, walls) &&
          !!nav.viewFor(candidate)
        );
      };
      let placedOnFace = false;
      if (options.style === 'salon') {
        // Start a compact group around eye level. Test positions tangent to framed
        // neighbors so mixed sizes can interlock without reducing their dimensions.
        const low = 0.04 + size.height / 2,
          high = (wall.height ?? HANGING_TOP) - low;
        const centerX = (min + max) / 2,
          clampY = (y: number) => Math.min(high, Math.max(low, y));
        const companion = eligible.find(
          (other) =>
            other !== id &&
            (heightsById.get(other) ?? Infinity) + size.height + options.gap <=
              (wall.height ?? HANGING_TOP) - 0.08,
        );
        const centerY = clampY(options.elevation);
        let first = centerY;
        if (companion) {
          const above = heightsById.get(companion)!;
          const separation = (above + size.height) / 2 + options.gap;
          first = Math.max(
            low,
            Math.min(
              (wall.height ?? HANGING_TOP) - 0.04 - above / 2 - separation,
              centerY - (above + options.gap) / 2,
            ),
          );
        }
        const heights = new Set([first, centerY, low, high]);
        const xs = new Set([centerX, min + size.width / 2, max - size.width / 2]);
        for (const n of neighbors) {
          heights.add(n.p.elevation);
          heights.add(n.p.elevation + (n.height + size.height) / 2 + options.gap);
          heights.add(n.p.elevation - (n.height + size.height) / 2 - options.gap);
          xs.add(n.center);
          xs.add(n.center + (n.width + size.width) / 2 + options.gap);
          xs.add(n.center - (n.width + size.width) / 2 - options.gap);
        }
        // Include positions beside doorways and corners when the focal point is obstructed.
        for (
          let x = min + size.width / 2;
          x <= max - size.width / 2;
          x += Math.max(0.15, size.width / 2)
        )
          xs.add(x);
        const orderedX = [...xs]
          .filter((x) => x >= min + size.width / 2 - 1e-7 && x <= max - size.width / 2 + 1e-7)
          .sort((a, b) => Math.abs(a - centerX) - Math.abs(b - centerX));
        const orderedY = [...heights]
          .filter((y) => y >= low - 1e-7 && y <= high + 1e-7)
          .sort(
            (a, b) =>
              Math.abs(a - (neighbors.length ? centerY : first)) -
              Math.abs(b - (neighbors.length ? centerY : first)),
          );
        for (const x of orderedX) {
          if (orderedY.some((y) => valid(x, y))) {
            placedOnFace = true;
            break;
          }
        }
      } else {
        const intervals = neighbors
          .filter(
            (n) =>
              Math.abs(candidate.elevation - n.p.elevation) <
              (size.height + n.height) / 2 + options.gap,
          )
          .map((n) => ({
            start: n.center - n.width / 2 - options.gap,
            end: n.center + n.width / 2 + options.gap,
          }))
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
          if (valid(x, elevation)) {
            placedOnFace = true;
            break;
          }
          x += 0.1;
        }
      }
      if (placedOnFace) {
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
    }
    if (fit) {
      placed.push(fit);
      placements = [...occupied, fit];
    } else
      skipped.push({
        id,
        reason:
          options.style === 'salon'
            ? 'No reachable wall face has enough clear space for this work.'
            : 'No reachable wall span has enough clear space at this height.',
      });
  }
  return { placements, placed, skipped };
}
