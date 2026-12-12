import type { Artwork } from '../lib/artwork.ts';
import { defaults } from '../lib/experience.ts';
import type { GallerySetup } from '../lib/gallery.ts';
import { moods } from '../lib/studio.ts';
import { createPresetLayout, galleryPresets } from '../presets/galleryPresets.ts';
import { planHanging } from './autoHang.ts';
import { anchorKey } from './navigation.ts';

export const styles = {
  minimal: {
    title: 'Minimalist',
    caption: 'White walls, pale ash and thin black frames',
    color: '#f9f8f2',
    floor: '3',
    gap: 0.54,
    mood: 'neutral',
    frame: { style: 'black', thickness: 0.016, mount: 0.04, depth: 0.022 },
  },
  salon: {
    title: 'Classical salon',
    caption: 'Forest green, walnut and gilded frames',
    color: '#234539',
    floor: '2',
    gap: 0.13,
    mood: 'warm',
    frame: { style: 'gold', thickness: 0.065, mount: 0.035, depth: 0.05 },
  },
  modern: {
    title: 'Contemporary',
    caption: 'Concrete, staggered heights and dramatic light',
    color: '#aaa59c',
    floor: '4',
    gap: 0.34,
    mood: 'dramatic',
    frame: undefined,
  },
} as const;
export type ExhibitionStyle = keyof typeof styles;

export function generateExhibition(
  artworks: Record<string, Artwork>,
  ids: string[],
  style: ExhibitionStyle,
) {
  const theme = styles[style];
  const count = ids.length;
  const target = count * (style === 'salon' ? 3 : style === 'minimal' ? 7 : 5);
  const ordered = [...galleryPresets].sort(
    (a, b) => Math.abs(a.width * a.height - target) - Math.abs(b.width * b.height - target),
  );
  const propose = (preset: (typeof ordered)[number]) => {
    const { width, height, stepSize } = preset;
    const dimensions = { width, height, stepSize };
    const paint = style === 'modern' ? undefined : { color: theme.color };
    const walls = Object.values(createPresetLayout(preset).rooms)
      .flatMap((room) => room.walls)
      .map((w) => ({
        ...w,
        height: 3,
        textureId: style === 'modern' ? '4' : '1',
        front: paint,
        back: paint,
      }));
    const setup: GallerySetup = {
      schemaVersion: 12,
      dimensions,
      generatorSettings: dimensions,
      activePresetId: preset.id,
      previewMode: '3d',
      walls,
      placements: [],
      floorTextureId: theme.floor,
      lighting: moods[theme.mood],
      experience: {
        ...defaults,
        typography: style === 'salon' ? 'serif' : 'sans',
        ceiling: style === 'minimal' ? 'skylight' : 'plaster',
      },
    };
    const result = planHanging(setup, artworks, {
      ids,
      wallIds: walls.map((w) => w.id),
      frame: theme.frame,
      gap: theme.gap,
      elevation: 1.45,
      style: style === 'salon' ? 'salon' : 'row',
      stagger: style === 'modern',
      rearrange: false,
    });
    setup.placements = result.placed.map((p, i) =>
      i < 4 && style !== 'minimal'
        ? { ...p, spotlight: { intensity: style === 'salon' ? 2 : 4, beam: 0.8 } }
        : p,
    );
    setup.tour = setup.placements.map((p) => ({
      placementId: p.id,
      anchor: anchorKey(setup, p),
      seconds: 5,
      caption: '',
    }));
    // Publishing uses the first work as the cover until an artist captures a custom one.
    const cover = [...setup.placements].sort(
      (a, b) =>
        Math.abs(a.width / a.height - 1200 / 630) - Math.abs(b.width / b.height - 1200 / 630),
    )[0];
    if (cover) setup.placements = [cover, ...setup.placements.filter((p) => p !== cover)];
    return { setup, preset, skipped: result.skipped, cover };
  };
  let best = propose(ordered[0]);
  for (const preset of ordered.slice(1)) {
    if (!best.skipped.length) break;
    if (preset.width * preset.height < best.preset.width * best.preset.height) continue;
    const proposal = propose(preset);
    if (proposal.skipped.length < best.skipped.length) best = proposal;
  }
  return best;
}
