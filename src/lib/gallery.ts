import type { RoomFinish, UpperFloor } from '../utils/floors.ts';
import type { StudioSettings } from './studio.ts';
import {
  createPresetLayout,
  DEFAULT_PRESET_ID,
  galleryPresets,
} from '../presets/galleryPresets.ts';
import type { CreateBaseProps } from '../compute/createBase.ts';
import type { TWall } from '../utils/types.ts';
import type { ArtworkPlacement } from './artwork.ts';

export type GallerySetup = StudioSettings & {
  schemaVersion: 12;
  roomFinishes?: RoomFinish[];
  upperFloors?: UpperFloor[];
  placements: ArtworkPlacement[];
  dimensions: CreateBaseProps;
  generatorSettings: CreateBaseProps;
  activePresetId: string | null;
  previewMode: '2d' | '3d';
  walls: TWall[];
  floorTextureId: string;
};

export function migrateGallerySetup(
  setup: Omit<GallerySetup, 'schemaVersion' | 'placements'> & {
    schemaVersion?: number;
    placements?: ArtworkPlacement[];
  },
): GallerySetup {
  if (
    setup.schemaVersion !== undefined &&
    setup.schemaVersion !== 2 &&
    setup.schemaVersion !== 3 &&
    setup.schemaVersion !== 4 &&
    setup.schemaVersion !== 5 &&
    setup.schemaVersion !== 6 &&
    setup.schemaVersion !== 7 &&
    setup.schemaVersion !== 8 &&
    setup.schemaVersion !== 9 &&
    setup.schemaVersion !== 10 &&
    setup.schemaVersion !== 11 &&
    setup.schemaVersion !== 12
  )
    throw new Error('This gallery uses an unsupported document version.');
  return { ...setup, schemaVersion: 12, placements: setup.placements ?? [] };
}

export type GallerySummary = { id: string; name: string; updatedAt: number };
export type SavedGallery = GallerySummary & { revision: number; setup: GallerySetup };

export function defaultGallerySetup(): GallerySetup {
  const preset = galleryPresets.find((item) => item.id === DEFAULT_PRESET_ID)!;
  const { width, height, stepSize } = preset;
  return {
    schemaVersion: 12,
    placements: [],
    dimensions: { width, height, stepSize },
    generatorSettings: { width, height, stepSize },
    activePresetId: preset.id,
    previewMode: '3d',
    walls: Object.values(createPresetLayout(preset).rooms).flatMap((room) => room.walls),
    floorTextureId: '1',
  };
}
