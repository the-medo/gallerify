import { defaults, type LightPreset } from '../lib/experience.ts';
import { moods } from '../lib/studio.ts';
import type { GallerySetup } from '../lib/gallery.ts';
import { buildingIssue } from './building.ts';

export function captureLight(scene: GallerySetup, name: string): LightPreset {
  return {
    name,
    lighting: scene.lighting ?? moods.neutral,
    lamps: (scene.experience?.objects ?? []).flatMap((o) =>
      o.lamp ? [{ id: o.id, lamp: o.lamp }] : [],
    ),
    spots: scene.placements.flatMap((p) => (p.spotlight ? [{ id: p.id, ...p.spotlight }] : [])),
  };
}
export function recallLight(scene: GallerySetup, preset: LightPreset) {
  const exp = scene.experience ?? defaults;
  const objects = exp.objects.map((o) => {
    const row = preset.lamps.find((l) => l.id === o.id);
    return row && !o.locked && o.lamp ? { ...o, lamp: row.lamp } : o;
  });
  const lighting = {
    ...preset.lighting,
    rooms: preset.lighting.rooms?.filter(
      (r) =>
        r.floor <= (scene.upperFloors?.length ?? 0) &&
        r.x < scene.dimensions.width &&
        r.z < scene.dimensions.height,
    ),
  };
  const placements = scene.placements.map((p) => {
    const entry = preset.spots.find((s) => s.id === p.id);
    return {
      ...p,
      spotlight: entry ? { beam: entry.beam, intensity: entry.intensity } : undefined,
    };
  });
  const patch = { lighting, placements, experience: { ...exp, objects } };
  return buildingIssue({ ...scene, ...patch }) ?? patch;
}
