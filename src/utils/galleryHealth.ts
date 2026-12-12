import type { GallerySetup } from '../lib/gallery.ts';
import { artworkMediaUrl, type DisplayArtwork } from '../lib/artwork.ts';
import { modelUrl } from '../lib/model-library.ts';
import { models } from '../lib/models.ts';
import { anchorKey, navigation } from './navigation.ts';
import { floorsOf, floorName } from './floors.ts';
import { placementsOverlap } from './artworkGeometry.ts';

export type HealthIssue = {
  category: 'Access' | 'View' | 'Tour' | 'Overlap' | 'Media';
  title: string;
  detail: string;
  floor: number;
  target: 'piece' | 'plan' | 'tour' | 'layers' | 'panorama';
  id?: string;
  stop?: number;
};
type Library = Record<string, DisplayArtwork>;
export type MediaCheck = { url: string; variant: string; id: string };
export function mediaChecks(scene: GallerySetup, library: Library) {
  const checks = new Map<string, MediaCheck>();
  function artwork(id: string) {
    const art = library[id];
    if (!art) return;
    for (const variant of ['thumbnail', 'scene', 'inspection'] as const) {
      const url = artworkMediaUrl(art, variant);
      checks.set(url, { url, id, variant });
    }
  }
  scene.placements.forEach((p) => artwork(p.artworkId));
  for (const item of scene.experience?.objects ?? []) {
    if (item.artworkId) artwork(item.artworkId);
    if (item.modelId) {
      const url = modelUrl(item.modelId);
      checks.set(url, { url, id: item.modelId, variant: 'model' });
    }
  }
  const panorama = scene.experience?.atmosphere?.panorama;
  if (panorama) artwork(panorama);
  return [...checks.values()];
}

export function galleryHealth(scene: GallerySetup, library: Library, failed: MediaCheck[] = []) {
  const nav = navigation(scene),
    issues: HealthIssue[] = [];
  const floorByWall = new Map<string, number>();
  const maps = floorsOf(scene).map((plan, i) => {
    plan.walls.forEach((w) => floorByWall.set(w.id, i));
    return Object.fromEntries(plan.walls.map((w) => [w.id, w]));
  });
  const title = (id: string) => library[id]?.title || 'Untitled artwork';
  const unavailable = (id: string, model = false) => {
    if (!model && !library[id]) return 'Image missing from the library.';
    const variants = failed
      .filter((m) => m.id === id && (m.variant === 'model') === model)
      .map((m) => m.variant);
    return variants.length ? 'File unavailable · ' + variants.join(', ') : '';
  };
  if (!nav.valid)
    issues.push({
      category: 'Access',
      title: 'Blocked entrance',
      detail: 'Place the entrance on clear floor space.',
      target: 'plan',
      floor: 0,
    });
  nav.connected.forEach((connected, i) => {
    if (i && !connected)
      issues.push({
        category: 'Access',
        title: floorName(i) + ' is unreachable',
        detail: 'Check the paths to both stair landings.',
        floor: i,
        target: 'plan',
      });
  });
  function view(id: string, name: string, floor: number) {
    const target = { title: name, floor, id, target: 'piece' as const };
    if (!nav.workView(id))
      issues.push({
        ...target,
        category: 'Access',
        detail: 'Visitors cannot reach a clear view. Check the route and the space in front.',
      });
    else if (!nav.workView(id, undefined, true))
      issues.push({
        ...target,
        category: 'View',
        detail: 'The centered view is obstructed. Visitors can use a closer or angled view.',
      });
  }
  for (const [i, p] of scene.placements.entries()) {
    const floor = floorByWall.get(p.wallId) ?? 0;
    const name = title(p.artworkId);
    const detail = unavailable(p.artworkId);
    if (detail)
      issues.push({ category: 'Media', title: name, detail, floor, id: p.id, target: 'piece' });
    view(p.id, name, floor);
    const walls = maps[floor];
    if (!walls[p.wallId]) continue;
    const overlaps = scene.placements
      .slice(i + 1)
      .filter((q) => walls[q.wallId] && placementsOverlap(p, q, walls));
    if (overlaps.length)
      issues.push({
        category: 'Overlap',
        title: name,
        floor,
        id: p.id,
        target: 'piece',
        detail:
          'Overlaps ' +
          title(overlaps[0].artworkId) +
          (overlaps.length > 1 ? ' and ' + (overlaps.length - 1) + ' more' : '') +
          '. Keep it if intentional.',
      });
  }
  for (const o of scene.experience?.objects ?? []) {
    const name = o.name ?? (o.artworkId ? title(o.artworkId) : models[o.kind].name);
    const detail = o.artworkId
      ? unavailable(o.artworkId)
      : o.modelId
      ? unavailable(o.modelId, true)
      : '';
    if (detail)
      issues.push({
        category: 'Media',
        title: name,
        detail,
        floor: o.floor,
        id: o.id,
        target: o.hidden ? 'layers' : 'piece',
      });
    if (o.artworkId && !o.hidden) view(o.id, name, o.floor);
  }
  const sky = scene.experience?.atmosphere?.panorama;
  if (sky && unavailable(sky))
    issues.push({
      category: 'Media',
      title: 'Panorama · ' + title(sky),
      detail: unavailable(sky),
      floor: 0,
      target: 'panorama',
    });
  scene.tour?.forEach((stop, i) => {
    if (nav.stopView(stop)) return;
    const art = scene.placements.find((p) => p.id === stop.placementId);
    const item = scene.experience?.objects.find((o) => o.id === stop.placementId);
    const id = art?.artworkId ?? item?.artworkId;
    const reason = !id
      ? 'The work was removed.'
      : item?.hidden
      ? 'This display is hidden.'
      : art && stop.anchor && stop.anchor !== anchorKey(scene, art)
      ? 'The artwork has moved.'
      : 'The saved view is unreachable.';
    issues.push({
      category: 'Tour',
      title: 'Stop ' + (i + 1) + (id ? ' · ' + title(id) : ''),
      detail: reason + ' Repair or remove the stop.',
      stop: i,
      target: 'tour',
      floor: art ? floorByWall.get(art.wallId) ?? 0 : item?.floor ?? 0,
    });
  });
  return issues;
}
