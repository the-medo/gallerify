import { moods } from '../../../lib/studio.ts';
import {
  floorsOf,
  floorElevations,
  floorRooms,
  roomMaterial,
  stairRect,
  subtractRect,
  type FloorPlan,
  type Stair,
} from '../../../utils/floors.ts';
import Staircase from './Staircase.tsx';
import { Color } from 'three';
import { useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import type { ExhibitionScene } from '../../../lib/publication.ts';
import type { DisplayArtwork } from '../../../lib/artwork.ts';
import Base3d from './Base3d.tsx';
import Wall3d from './Wall3d.tsx';
import ArtworkMesh from './ArtworkMesh.tsx';

type SceneProps = {
  onMedia?: (id: string, ready: boolean, failed?: boolean) => void;
  slug?: string;
  setup: ExhibitionScene;
  artworks: Record<string, DisplayArtwork>;
  selectedWallIds?: Record<string, true | undefined>;
  selectedPlacementId?: string | null;
  onWallClick?: (id: string, event: ThreeEvent<MouseEvent>) => void;
  onArtworkClick?: (placementId: string) => void;
  onlyFloor?: number;
};

export default function GalleryScene(props: SceneProps) {
  const { setup, onlyFloor } = props;
  const plans = useMemo(() => floorsOf(setup), [setup]);
  const elevations = floorElevations(plans);
  const stairs = setup.upperFloors ?? [];
  const light = setup.lighting ?? moods.neutral;
  const lit = new Set(
    setup.placements
      .filter((p) => p.spotlight)
      .slice(0, light.quality === 'high' ? 8 : 4)
      .map((p) => p.id),
  );
  const color = new Color(0xffffff).lerp(new Color(0xffbf81), light.warmth);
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
      {plans.map(
        (plan, i) =>
          (onlyFloor === undefined || onlyFloor === i) && (
            <group key={i} position={[0, onlyFloor === undefined ? elevations[i] : 0, 0]}>
              <FloorScene {...props} lit={lit} plan={plan} well={stairs[i - 1]?.stair} />
            </group>
          ),
      )}
      {stairs.map(
        ({ stair }, i) =>
          (onlyFloor === undefined || i === onlyFloor || i + 1 === onlyFloor) && (
            <group
              key={i}
              position={[
                0,
                elevations[i] - (onlyFloor === undefined ? 0 : elevations[onlyFloor]),
                0,
              ]}
            >
              <Staircase
                stair={stair}
                rise={elevations[i + 1] - elevations[i]}
                width={setup.dimensions.width}
                height={setup.dimensions.height}
              />
            </group>
          ),
      )}
    </>
  );
}
function FloorScene({
  plan,
  lit,
  well,
  onMedia,
  setup,
  slug,
  artworks,
  selectedWallIds = {},
  selectedPlacementId,
  onWallClick,
  onArtworkClick,
}: SceneProps & { plan: FloorPlan; well?: Stair; lit: Set<string> }) {
  const walls = useMemo(() => Object.fromEntries(plan.walls.map((w) => [w.id, w])), [plan.walls]);
  const { width, height } = setup.dimensions;
  const surfaces = useMemo(() => {
    const rooms = plan.roomFinishes?.length
      ? floorRooms(width, height, plan.walls, setup.dimensions.stepSize)
      : [{ areas: [{ x: 0, z: 0, width, depth: height }], label: { x: width / 2, z: height / 2 } }];
    return rooms.flatMap((r) =>
      r.areas
        .flatMap((a) => subtractRect(a, well && stairRect(well)))
        .map((rect) => ({ ...rect, texture: roomMaterial(plan, r) })),
    );
  }, [plan, well, width, height, setup.dimensions.stepSize]);
  return (
    <>
      {surfaces.map((r) => (
        <Base3d
          key={r.x + ',' + r.z}
          width={r.width}
          height={r.depth}
          x={r.x + (r.width - width) / 2}
          z={r.z + (r.depth - height) / 2}
          floorTextureId={r.texture}
        />
      ))}
      {plan.walls.map((wall) => (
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
              lit={lit.has(placement.id)}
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
