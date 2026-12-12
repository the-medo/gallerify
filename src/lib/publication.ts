import type { DisplayArtwork } from './artwork.ts';
import type { GallerySetup } from './gallery.ts';

export type ExhibitionScene = Pick<
  GallerySetup,
  | 'architecture'
  | 'experience'
  | 'roomFinishes'
  | 'upperFloors'
  | 'dimensions'
  | 'walls'
  | 'floorTextureId'
  | 'placements'
  | 'lighting'
  | 'entrance'
  | 'tour'
> & { schemaVersion: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12; coverId?: string };
export type ExhibitionDetails = {
  title: string;
  introduction: string;
  visibility: 'public' | 'unlisted';
  artist: string;
  bio: string;
  contact: string;
};
export type Exhibition = {
  details: ExhibitionDetails;
  scene: ExhibitionScene;
  artworks: DisplayArtwork[];
};
export type PublicationStatus = {
  slug: string | null;
  generation: number;
  details: ExhibitionDetails | null;
  live: Exhibition | null;
};

export function exhibitionScene({
  schemaVersion,
  architecture,
  experience,
  dimensions,
  walls,
  roomFinishes,
  upperFloors,
  floorTextureId,
  placements,
  lighting,
  entrance,
  tour,
  cover,
}: GallerySetup): ExhibitionScene {
  if (experience) {
    const hidden = new Set(experience.objects.filter((o) => o.hidden).map((o) => o.id));
    if (hidden.size) tour = tour?.filter((s) => !hidden.has(s.placementId));
    experience = {
      ...experience,
      objects: experience.objects
        .filter((o) => !o.hidden)
        .map((o) => {
          const copy = { ...o };
          delete copy.layer;
          delete copy.name;
          delete copy.locked;
          delete copy.hidden;
          return copy;
        }),
    };
  }
  return {
    schemaVersion,
    architecture,
    experience: experience?.presets ? { ...experience, presets: undefined } : experience,
    dimensions,
    walls,
    roomFinishes,
    upperFloors,
    floorTextureId,
    placements,
    lighting,
    entrance,
    tour,
    coverId: cover?.id,
  };
}

export function displayedArtwork({
  id,
  title,
  description,
  medium,
  year,
  physicalWidth,
  physicalHeight,
  pixelWidth,
  pixelHeight,
  mediaVersion,
}: DisplayArtwork): DisplayArtwork {
  return {
    id,
    title,
    description,
    medium,
    year,
    physicalWidth,
    physicalHeight,
    pixelWidth,
    pixelHeight,
    mediaVersion,
  };
}

export function worksInScene(
  scene: Pick<ExhibitionScene, 'placements' | 'experience'>,
): { id: string; artworkId: string }[] {
  return [
    ...scene.placements,
    ...(scene.experience?.objects ?? []).flatMap((o) =>
      !o.hidden && o.artworkId ? [{ id: o.id, artworkId: o.artworkId }] : [],
    ),
  ];
}
// A panorama needs access to its image but has no placement or tour stop.
export function mediaIds(scene: Pick<ExhibitionScene, 'placements' | 'experience'>) {
  const ids = new Set(worksInScene(scene).map((p) => p.artworkId));
  const sky = scene.experience?.atmosphere?.panorama;
  if (sky) ids.add(sky);
  return [...ids];
}
export function modelIds(scene: Pick<ExhibitionScene, 'experience'>) {
  return [
    ...new Set(
      (scene.experience?.objects ?? []).flatMap((o) => (!o.hidden && o.modelId ? [o.modelId] : [])),
    ),
  ];
}
