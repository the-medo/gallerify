import type { GallerySetup } from '../lib/gallery.ts';
import type { ArtworkPlacement } from '../lib/artwork.ts';
import type { Frame } from '../lib/studio.ts';
import {
  holdsModel,
  isDisplay,
  isLamp,
  overhead,
  MAX_LAMPS,
  type Furnishing,
  type ObjectKind,
} from '../lib/experience.ts';
import type { WallMap } from './types.ts';
import {
  faceCoordinates,
  placementIssue,
  placementsOverlap,
  wallBasis,
} from './artworkGeometry.ts';
import {
  copies,
  clean,
  replace,
  adjust,
  align,
  type Adjustment,
  type Alignment,
} from './arrangeObjects.ts';
import { applyPlacements, decorIssue, moveItem, movePiece } from './directEditing.ts';
import { navigation } from './navigation.ts';

export type Decoration =
  | { type: 'arrange'; delta: Adjustment; mode?: Alignment; copy: boolean }
  | { type: 'frame'; frame?: Frame }
  | { type: 'replace'; kind: ObjectKind }
  | { type: 'art'; right: number; up: number; scale: number; copy: boolean }
  | { type: 'item'; x: number; z: number; copy: boolean };

export function decorationLabel(action: Decoration) {
  switch (action.type) {
    case 'art':
      return action.copy
        ? 'Duplicate artwork'
        : action.scale !== 1
        ? 'Resize artwork'
        : 'Move artwork';
    case 'arrange':
      return action.copy ? 'Duplicate selection' : 'Arrange selection';
    case 'item':
      return action.copy ? 'Duplicate furniture' : 'Move furniture';
    case 'frame':
      return 'Apply frame';
    case 'replace':
      return 'Replace furniture';
  }
}

// The drag preview works against a disposable document. No undo record or
// tour stop is created until a successful drop. Group copies get new IDs.
export function copyForDrag(setup: GallerySetup, id: string) {
  const art = setup.placements.find((p) => p.id === id);
  const sources = new Map<string, string>();
  if (art) {
    if (setup.placements.length >= 200) return 'A gallery can hold 200 artwork placements.';
    const p = { ...art, id: crypto.randomUUID() };
    sources.set(p.id, id);
    return { setup: { ...setup, placements: [...setup.placements, p] }, id: p.id, sources };
  }
  const exp = setup.experience;
  const item = exp?.objects.find((o) => o.id === id);
  if (!exp || !item || item.hidden) return 'Select a visible piece.';
  const group = exp.objects.filter(
    (o) => o === item || (item.groupId && o.groupId === item.groupId && o.floor === item.floor),
  );
  if (group.some((o) => o.locked)) return 'Unlock the piece or its group in Layers first.';
  const next = copies(group);
  const objects = [...exp.objects, ...next];
  if (objects.length > 80 || objects.filter((o) => o.lamp).length > MAX_LAMPS)
    return 'A gallery can hold 80 objects and 12 lamps.';
  next.forEach((o, i) => sources.set(o.id, group[i].id));
  return {
    setup: { ...setup, experience: { ...exp, objects } },
    id: next[group.indexOf(item)].id,
    sources,
  };
}

export function canSwap(item: Furnishing, kind: ObjectKind) {
  return (
    kind !== 'custom' &&
    isLamp(kind) === isLamp(item.kind) &&
    overhead(kind) === overhead(item.kind) &&
    (!item.artworkId || isDisplay(kind)) &&
    (!item.modelId || holdsModel(kind)) &&
    (kind !== 'column' || (!item.lift && (!item.scale || item.scale === 1)))
  );
}
export function swapModel(item: Furnishing, kind: ObjectKind): Furnishing {
  return { ...item, kind, ...(kind === 'column' ? { scale: undefined, lift: undefined } : {}) };
}

export function applyFrame(
  setup: GallerySetup,
  walls: WallMap,
  pieces: ArtworkPlacement[],
  frame?: Frame,
) {
  const changed = pieces.map((p) => ({ ...p, frame }));
  for (const p of changed) {
    const issue = placementIssue(p, walls);
    if (issue) return issue;
  }
  const ids = new Set(pieces.map((p) => p.id));
  const above = changed.some((p) =>
    setup.placements.some((q) => !ids.has(q.id) && placementsOverlap(p, q, walls)),
  );
  return applyPlacements(setup, changed, above);
}

export function draggedAction(
  before: GallerySetup,
  after: Partial<GallerySetup>,
  walls: WallMap,
  source: string,
  id: string,
): Decoration | undefined {
  const a = before.placements.find((p) => p.id === source),
    b = after.placements?.find((p) => p.id === id);
  if (a && b) {
    const c = faceCoordinates(a, walls[b.wallId], b.side, walls);
    const right = c
      ? b.u * b.side - c.center
      : (b.u / wallBasis(walls[b.wallId]).length - a.u / wallBasis(walls[a.wallId]).length) *
        wallBasis(walls[b.wallId]).length *
        b.side;
    return {
      type: 'art',
      right,
      up: b.elevation - a.elevation,
      scale: b.width / a.width,
      copy: source !== id,
    };
  }
  const from = before.experience?.objects.find((o) => o.id === source),
    to = after.experience?.objects.find((o) => o.id === id);
  if (from && to) return { type: 'item', x: to.x - from.x, z: to.z - from.z, copy: source !== id };
}

export function decorate(
  setup: GallerySetup,
  walls: WallMap,
  selected: string,
  action: Decoration,
) {
  const duplicate = 'copy' in action && action.copy ? copyForDrag(setup, selected) : undefined;
  if (typeof duplicate === 'string') return duplicate;
  const doc = duplicate?.setup ?? setup,
    id = duplicate?.id ?? selected;
  if (action.type === 'art' || action.type === 'frame') {
    const p = doc.placements.find((p) => p.id === id && walls[p.wallId]);
    if (!p) return 'Select a wall artwork first.';
    const change =
      action.type === 'frame'
        ? applyFrame(doc, walls, [p], action.frame)
        : movePiece(
            doc,
            {
              ...p,
              u: clean(p.u + action.right * p.side),
              elevation: clean(p.elevation + action.up),
              width: p.width * action.scale,
              height: p.height * action.scale,
            },
            walls,
            { nav: navigation(doc) },
          );
    return typeof change === 'string' ? change : { id, change };
  }
  const exp = doc.experience,
    item = exp?.objects.find((o) => o.id === id);
  if (!exp || !item || item.hidden) return 'Select a visible object first.';
  if (
    item.locked ||
    (item.groupId && exp.objects.some((o) => o.groupId === item.groupId && o.locked))
  )
    return 'Unlock the piece or its group in Layers first.';
  if (action.type === 'replace') {
    if (!canSwap(item, action.kind)) return 'Choose a compatible model for this piece.';
    if (item.kind === action.kind) return 'This piece already uses that model.';
    const experience = { ...exp, objects: replace(exp.objects, [swapModel(item, action.kind)]) };
    return decorIssue(setup, { ...doc, experience }) ?? { id, change: { experience } };
  }
  if (action.type === 'arrange') {
    const members = exp.objects.filter(
      (o) => o === item || (item.groupId && o.groupId === item.groupId && o.floor === item.floor),
    );
    const updated = transformSelection(members, action);
    if (typeof updated === 'string') return updated;
    const experience = { ...exp, objects: replace(exp.objects, updated) };
    return decorIssue(setup, { ...doc, experience }) ?? { id, change: { experience } };
  }
  const change = moveItem(
    doc,
    { ...item, x: clean(item.x + action.x), z: clean(item.z + action.z) },
    setup,
  );
  return typeof change === 'string' ? change : { id, change };
}

export function transformSelection(
  selected: Furnishing[],
  action: Extract<Decoration, { type: 'arrange' }>,
) {
  const { mode, delta } = action;
  if (mode && selected.length < (mode.startsWith('Space') ? 3 : 2))
    return 'Select more pieces to repeat this alignment.';
  const objects = adjust(mode ? align(selected, mode) : selected, delta);
  if (
    objects.some(
      (o) =>
        (o.scale ?? 1) < 0.2 || (o.scale ?? 1) > 4 || (o.lift ?? 0) < 0 || (o.lamp?.drop ?? 0) < 0,
    )
  )
    return 'This adjustment exceeds the allowed size or height.';
  return objects;
}
