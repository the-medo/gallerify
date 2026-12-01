import { moods } from '../../../lib/studio.ts';
import { Color } from 'three';
import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { ExhibitionScene } from '../../../lib/publication.ts';
import type { DisplayArtwork } from '../../../lib/artwork.ts';
import Base3d from './Base3d.tsx';
import Wall3d from './Wall3d.tsx';
import ArtworkMesh from './ArtworkMesh.tsx';

export default function GalleryScene({
  onMedia,
  setup,
  slug,
  artworks,
  selectedWallIds = {},
  selectedPlacementId,
  onWallClick,
  onArtworkClick,
}: {
  onMedia?: (id: string, ready: boolean, failed?: boolean) => void;
  slug?: string;
  setup: ExhibitionScene;
  artworks: Record<string, DisplayArtwork>;
  selectedWallIds?: Record<string, true | undefined>;
  selectedPlacementId?: string | null;
  onWallClick?: (id: string, event: ThreeEvent<MouseEvent>) => void;
  onArtworkClick?: (placementId: string) => void;
}) {
  const walls = useMemo(
    () => Object.fromEntries(setup.walls.map((wall) => [wall.id, wall])),
    [setup.walls],
  );
  const { width, height } = setup.dimensions;
  const light = setup.lighting ?? moods.neutral;
  const color = new Color(0xffffff).lerp(new Color(0xffbf81), light.warmth);
  let spots = 0;
  return (
    <>
      <color attach="background" args={['#eae2d2']} />
      <hemisphereLight
        args={[color, '#b7a58a', (light.mood === 'dramatic' ? 0.95 : 2.4) * light.brightness]}
      />
      <directionalLight
        position={[4, 8, 3]}
        color={color}
        intensity={(light.mood === 'dramatic' ? 2.8 : 1.2) * light.brightness}
        castShadow={light.quality === 'high'}
      />
      <Base3d width={width} height={height} floorTextureId={setup.floorTextureId} />
      {setup.walls.map((wall) => (
        <Wall3d
          key={wall.id}
          wall={wall}
          walls={walls}
          width={width}
          height={height}
          selected={Boolean(selectedWallIds[wall.id])}
          onClick={onWallClick ? (event) => onWallClick(wall.id, event) : undefined}
        />
      ))}
      {setup.placements.map(
        (placement) =>
          walls[placement.wallId] && (
            <ArtworkMesh
              onLoad={onMedia}
              lit={!!placement.spotlight && spots++ < (light.quality === 'high' ? 8 : 4)}
              slug={slug}
              key={placement.id}
              artwork={artworks[placement.artworkId]}
              placement={placement}
              wall={walls[placement.wallId]}
              width={width}
              height={height}
              selected={selectedPlacementId === placement.id}
              onSelect={onArtworkClick ? () => onArtworkClick(placement.id) : undefined}
            />
          ),
      )}
    </>
  );
}
