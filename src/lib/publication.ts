import type { DisplayArtwork } from './artwork.ts';
import type { GallerySetup } from './gallery.ts';

export type ExhibitionScene = Pick<
  GallerySetup,
  | 'roomFinishes'
  | 'upperFloors'
  | 'dimensions'
  | 'walls'
  | 'floorTextureId'
  | 'placements'
  | 'lighting'
  | 'entrance'
  | 'tour'
> & { schemaVersion: 2 | 3 | 4; coverId?: string };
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
  return {
    schemaVersion,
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
