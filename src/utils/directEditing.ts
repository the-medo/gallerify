import { worksInScene } from '../lib/publication.ts';
import { editMember } from './arrangeObjects.ts';
import type { ArtworkPlacement } from '../lib/artwork.ts';
import type { Furnishing } from '../lib/experience.ts';
import type { GallerySetup } from '../lib/gallery.ts';
import type { WallMap } from './types.ts';
import {
  bringFramesForward,
  faceCoordinates,
  outerSize,
  placementIssue,
  placementsOverlap,
  wallBasis,
} from './artworkGeometry.ts';
import { buildingIssue } from './building.ts';
import { anchorKey, navigation } from './navigation.ts';

const snapTo = (value: number, targets: number[], snap: boolean) => {
  if (!snap) return Math.round(value * 1000) / 1000;
  let distance = 0.055,
    nearest = Math.round(value * 20) / 20;
  for (const n of targets)
    if (Math.abs(n - value) < distance) {
      nearest = n;
      distance = Math.abs(n - value);
    }
  return nearest;
};
export function alignPiece(
  p: ArtworkPlacement,
  others: ArtworkPlacement[],
  walls: WallMap,
  snap: boolean,
) {
  const wall = walls[p.wallId],
    size = outerSize(p);
  const x = [wallBasis(wall).length / 2],
    y = [1.5];
  for (const other of others) {
    if (other.id === p.id) continue;
    const c = faceCoordinates(other, wall, p.side, walls);
    if (!c) continue;
    const center = c.center * p.side,
      box = outerSize(other);
    x.push(center);
    y.push(other.elevation);
    for (const sign of [-1, 1]) {
      x.push(
        center + (sign * (size.width - box.width)) / 2,
        center + sign * ((size.width + box.width) / 2 + 0.2),
      );
      y.push(other.elevation + (sign * (size.height - box.height)) / 2);
    }
  }
  return { ...p, u: snapTo(p.u, x, snap), elevation: snapTo(p.elevation, y, snap) };
}

export function resizePiece(
  p: ArtworkPlacement,
  width: number,
  others: ArtworkPlacement[],
  snap: boolean,
) {
  const ratio = p.height / p.width;
  const w = Math.max(
    0.05,
    0.05 / ratio,
    snapTo(
      width,
      others
        .filter((q) => q.id !== p.id && q.wallId === p.wallId && q.side === p.side)
        .map((q) => q.width),
      snap,
    ),
  );
  return { ...p, width: w, height: w * ratio };
}
export function alignItem(
  item: Furnishing,
  x: number,
  z: number,
  setup: GallerySetup,
  snap: boolean,
) {
  const others = setup.experience!.objects.filter(
    (o) =>
      o.id !== item.id && o.floor === item.floor && (!item.groupId || o.groupId !== item.groupId),
  );
  return {
    ...item,
    x: snapTo(x, [setup.dimensions.width / 2, ...others.map((o) => o.x)], snap),
    z: snapTo(z, [setup.dimensions.height / 2, ...others.map((o) => o.z)], snap),
  };
}

export function movePiece(
  setup: GallerySetup,
  p: ArtworkPlacement,
  walls: WallMap,
  drag?: { nav: ReturnType<typeof navigation> },
) {
  const issue = placementIssue(p, walls);
  if (issue) return issue;
  const overlap = setup.placements.some((q) => q.id !== p.id && placementsOverlap(p, q, walls));
  if (overlap && !drag) return 'Leave space between the frames.';
  const nav = drag?.nav ?? navigation(setup);
  if (!nav.viewFor(p)) return 'Choose a position visitors can reach.';
  const previous = setup.placements.find((q) => q.id === p.id);
  if (!drag && previous && nav.fullView(previous) && !nav.fullView(p))
    return 'Leave enough space to see the whole frame.';
  return applyPlacements(setup, [p], overlap, nav);
}

// Update a whole selection and any linked tour views in one edit.
export function applyPlacements(
  setup: GallerySetup,
  pieces: ArtworkPlacement[],
  bringToFront: boolean,
  nav?: ReturnType<typeof navigation>,
) {
  const changes = new Map(pieces.map((p) => [p.id, p]));
  const updated = setup.placements.map((p) => changes.get(p.id) ?? p);
  const placements = bringToFront ? bringFramesForward(updated, new Set(changes.keys())) : updated;
  const tour = setup.tour?.map((stop) => {
    const p = changes.get(stop.placementId);
    if (!p) return stop;
    const view =
      stop.view && (nav ??= navigation(setup)).viewFor(p, stop.view) ? stop.view : undefined;
    return { ...stop, anchor: anchorKey(setup, p), view };
  });
  return { placements, tour };
}
export function moveItem(setup: GallerySetup, item: Furnishing, before = setup) {
  const exp = setup.experience!;
  const from = exp.objects.find((o) => o.id === item.id)!;
  const experience = { ...exp, objects: editMember(exp.objects, from, item) };
  const issue = decorIssue(before, { ...setup, experience });
  return issue ?? { experience };
}
export function decorIssue(setup: GallerySetup, next: GallerySetup) {
  if (
    setup.experience?.objects.some(
      (o) =>
        o.locked &&
        JSON.stringify(next.experience?.objects.find((t) => t.id === o.id)) !== JSON.stringify(o),
    )
  )
    return 'Unlock the affected pieces in Layers before editing.';
  return decorPlacementIssue(setup, next);
}
// Visibility can be changed even on a locked layer, but restoring its obstacles
// still needs the same navigation checks as a move.
export function decorPlacementIssue(setup: GallerySetup, next: GallerySetup) {
  const issue = buildingIssue(next);
  if (issue) return issue;
  const works = new Set(worksInScene(next).map((w) => w.id));
  const before = navigation(setup),
    after = navigation(next);
  if (
    before.connected.some((c, i) => c && !after.connected[i]) ||
    setup.placements.some((p) => before.viewFor(p) && !after.viewFor(p)) ||
    setup.tour?.some(
      (stop) => works.has(stop.placementId) && before.stopView(stop) && !after.stopView(stop),
    )
  )
    return 'Keep the entrance, stairs, artworks and tour stops accessible.';
  if (
    next.experience?.objects.some(
      (o) =>
        !o.hidden &&
        o.artworkId &&
        !after.workView(o.id) &&
        (!setup.experience?.objects.some((old) => old.id === o.id && old.artworkId) ||
          before.workView(o.id)),
    )
  )
    return 'Leave space in front of each display so visitors can see the art.';
  if (setup.placements.some((p) => before.fullView(p) && !after.fullView(p)))
    return 'Leave enough space to see the whole frame.';
  return null;
}
