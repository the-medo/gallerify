import { frameLifts } from '../../../utils/artworkGeometry.ts';
import { hasOpenings } from '../../../utils/architecture.ts';
import { DaylightCycle, Precipitation, MovingFog } from './Weather.tsx';
import { styleInRoom, finishRuns } from '../../../utils/interiors.ts';
import { floorColors } from '../../../lib/interiors.ts';
import { PatternFloor, FloorRug } from './Materials.tsx';
import Joinery from './Joinery.tsx';
import RoofWindow from './Rooflight.tsx';
import { CurvedWall } from './Architecture.tsx';
import { CourtGround, Horizon } from './Outdoors.tsx';
import { RoomLighting, useRoomLighting } from './roomLighting.ts';
import Interior from './Interior.tsx';
import WallDisplays from './WallDisplays.tsx';
import { daylight, moods } from '../../../lib/studio.ts';
import {
  ceilingHeight,
  cutCourtyards,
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
import { useMemo, useLayoutEffect } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import type { ExhibitionScene } from '../../../lib/publication.ts';
import type { DisplayArtwork } from '../../../lib/artwork.ts';
import Base3d from './Base3d.tsx';
import Wall3d from './Wall3d.tsx';
import ArtworkMesh from './ArtworkMesh.tsx';

type SceneProps = {
  onMedia?: (id: string, ready: boolean, failed?: boolean) => void;
  slug?: string;
  showLabels?: boolean;
  artist?: string;
  onObjectClick?: (id: string) => void;
  onFloorClick?: (point: { x: number; z: number }, floor: number) => void;
  setup: ExhibitionScene;
  artworks: Record<string, DisplayArtwork>;
  selectedWallIds?: Record<string, true | undefined>;
  selectedObjectId?: string | null;
  selectedPlacementId?: string | null;
  editing?: boolean;
  onCurveClick?: () => void;
  onWallClick?: (id: string, event: ThreeEvent<MouseEvent>) => void;
  onArtworkClick?: (placementId: string) => void;
  onlyFloor?: number;
  hideRooflights?: boolean;
  hiddenWalls?: Set<string>;
  darkStage?: boolean;
};

export default function GalleryScene(props: SceneProps) {
  const { setup, onlyFloor } = props;
  // The scene is static while visitors walk. Reuse the shadow maps until a
  // floor or light changes. Async model instances also request a refresh.
  const shadows = useThree((state) => state.gl.shadowMap);
  useLayoutEffect(() => {
    const auto = shadows.autoUpdate;
    shadows.autoUpdate = false;
    shadows.needsUpdate = true;
    return () => {
      shadows.autoUpdate = auto;
    };
  }, [shadows, setup, onlyFloor, props.hideRooflights, props.hiddenWalls]);
  const { walls, floorTextureId, roomFinishes, upperFloors } = setup;
  const plans = useMemo(
    () => floorsOf({ walls, floorTextureId, roomFinishes, upperFloors }),
    [walls, floorTextureId, roomFinishes, upperFloors],
  );
  const elevations = floorElevations(plans);
  const stairs = setup.upperFloors ?? [];
  const light = setup.lighting ?? moods.neutral;
  const lit = new Set(
    setup.placements
      .filter((p) => p.spotlight)
      .slice(0, light.quality === 'high' ? 8 : 4)
      .map((p) => p.id),
  );
  const air = setup.experience?.atmosphere;
  const sun = light.sun ?? (hasOpenings(setup.architecture) ? daylight : undefined),
    night = !air?.cycle && sun?.period === 'night';
  const color = new Color(night ? '#afbffc' : '#ffffff').lerp(new Color(0xffbf81), light.warmth);
  const altitude = ((sun?.altitude ?? 58) * Math.PI) / 180,
    azimuth = ((sun?.direction ?? 53.13) * Math.PI) / 180;
  const span = Math.ceil(
    Math.hypot(setup.dimensions.width, setup.dimensions.height) / 2 +
      (onlyFloor === undefined ? elevations[elevations.length - 1] ?? 0 : 0) +
      4,
  );
  const reach = 2 * span * Math.cos(altitude);
  const shadowSize = light.quality === 'high' ? 2048 : 1024;
  return (
    <>
      {air && air.fog > 0 && <MovingFog amount={air.fog} night={night} />}
      {air && air.weather !== 'clear' && air.density > 0 && (
        <Precipitation
          settings={air}
          width={setup.dimensions.width}
          height={setup.dimensions.height}
          roof={
            (onlyFloor === undefined ? elevations[plans.length - 1] : 0) +
            ceilingHeight(plans[onlyFloor ?? plans.length - 1])
          }
          base={onlyFloor === undefined ? elevations[plans.length - 1] : 0}
          courts={
            onlyFloor === undefined || onlyFloor === plans.length - 1
              ? setup.architecture?.courtyards
              : undefined
          }
        />
      )}
      {air?.cycle && (
        <DaylightCycle
          settings={air}
          span={span}
          brightness={light.brightness}
          sunlight={(light.mood === 'dramatic' ? 2.8 : 1.2) * (sun?.intensity ?? 1)}
          ambient={light.mood === 'dramatic' ? 0.95 : 2.4}
        />
      )}
      <color
        attach="background"
        args={[night ? '#111629' : props.darkStage ? '#333936' : '#eae2d2']}
      />
      {(air ||
        hasOpenings(setup.architecture) ||
        plans.some((p) => p.walls.some((w) => w.glass || w.windows?.length))) && (
        <Horizon
          onMedia={props.onMedia}
          key={String(air?.cycle)}
          panorama={air?.panorama ? props.artworks[air.panorama] : undefined}
          rotation={air?.rotation}
          slug={props.slug}
          night={night}
          width={setup.dimensions.width}
          height={setup.dimensions.height}
        />
      )}
      <hemisphereLight
        name="Ambient"
        key={'ambient' + !!air?.cycle}
        args={[
          color,
          night ? '#645572' : '#b7a58a',
          (light.mood === 'dramatic' ? 0.95 : 2.4) * light.brightness * (night ? 0.36 : 1),
        ]}
      />
      <directionalLight
        name="Sun"
        key={'sun' + !!air?.cycle}
        position={[
          reach * Math.sin(azimuth),
          2 * span * Math.sin(altitude),
          reach * Math.cos(azimuth),
        ]}
        color={night ? '#adccff' : color}
        intensity={
          (light.mood === 'dramatic' ? 2.8 : 1.2) *
          light.brightness *
          (sun?.intensity ?? 1) *
          (night ? 0.44 : 1)
        }
        castShadow={sun?.shadows ?? light.quality === 'high'}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-left={-span}
        shadow-camera-right={span}
        shadow-camera-bottom={-span}
        shadow-camera-top={span}
        shadow-camera-near={0.1}
        shadow-camera-far={span * 4}
        shadow-normalBias={0.025}
        shadow-bias={-0.0002}
      />
      {plans.map(
        (plan, i) =>
          (onlyFloor === undefined || onlyFloor === i) && (
            <group key={i} position={[0, onlyFloor === undefined ? elevations[i] : 0, 0]}>
              <FloorScene {...props} floor={i} lit={lit} plan={plan} well={stairs[i - 1]?.stair} />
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
  floor,
  hideRooflights,
  hiddenWalls,
  artist,
  onObjectClick,
  onFloorClick,
  showLabels,
  lit,
  well,
  onMedia,
  setup,
  slug,
  artworks,
  selectedWallIds = {},
  selectedPlacementId,
  selectedObjectId,
  editing,
  onCurveClick,
  onWallClick,
  onArtworkClick,
}: SceneProps & { floor: number; plan: FloorPlan; well?: Stair; lit: Set<string> }) {
  const walls = useMemo(() => Object.fromEntries(plan.walls.map((w) => [w.id, w])), [plan.walls]);
  const { width, height } = setup.dimensions;
  const lifts = useMemo(
    () => frameLifts(setup.placements, walls, editing ? selectedPlacementId : null),
    [setup.placements, walls, editing, selectedPlacementId],
  );
  const field = useRoomLighting(
    plan,
    floor,
    setup.lighting?.rooms,
    width,
    height,
    setup.dimensions.stepSize,
  );
  const architecture = setup.architecture;
  const schemes = setup.experience?.interiors;
  const { surfaces, runs } = useMemo(() => {
    const rooms =
      plan.roomFinishes?.length || schemes?.length
        ? floorRooms(width, height, plan.walls, setup.dimensions.stepSize)
        : [
            {
              areas: [{ x: 0, z: 0, width, depth: height }],
              label: { x: width / 2, z: height / 2 },
            },
          ];
    const styles = rooms.map((r) => styleInRoom(schemes, floor, r));
    const runs = finishRuns(walls, rooms, styles).filter((run) => !hiddenWalls?.has(run.wallId));
    const surfaces = rooms.flatMap((r, i) =>
      r.areas
        .flatMap((a) => subtractRect(a, well && stairRect(well)))
        .flatMap((a) => cutCourtyards(a, { architecture }, floor))
        .map((rect) => ({
          ...rect,
          paving: styles[i]?.paving ?? 'original',
          texture: roomMaterial(plan, r),
        })),
    );
    return { runs, surfaces };
  }, [
    plan,
    well,
    width,
    height,
    setup.dimensions.stepSize,
    architecture,
    floor,
    schemes,
    walls,
    hiddenWalls,
  ]);
  const floorClick = onFloorClick
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta <= 5) onFloorClick({ x: e.point.x, z: e.point.z }, floor);
      }
    : undefined;
  return (
    <RoomLighting.Provider value={field}>
      <group position={[-width / 2, 0, -height / 2]}>
        {runs.length > 0 && <Joinery runs={runs} />}
        {!hideRooflights &&
          architecture?.rooflights
            ?.filter((r) => r.floor === floor)
            .map((r) => <RoofWindow key={r.id} light={r} top={ceilingHeight(plan)} />)}
        {(Object.keys(floorColors) as (keyof typeof floorColors)[]).map((pattern) => {
          const areas = surfaces.filter((a) => a.paving === pattern);
          return areas.length ? (
            <PatternFloor key={pattern} pattern={pattern} areas={areas} onClick={floorClick} />
          ) : null;
        })}
        {setup.experience?.rugs
          ?.filter((r) => r.floor === floor)
          .map((r) => <FloorRug key={r.id} rug={r} onClick={floorClick} />)}
        {architecture?.curves
          .filter((c) => c.floor === floor)
          .map((c) => <CurvedWall key={c.id} curve={c} onClick={onCurveClick} />)}
        {architecture?.courtyards
          .filter((c) => c.floor === floor)
          .map((c) => <CourtGround key={c.id} court={c} onClick={floorClick} />)}
      </group>
      <Interior
        selectedObjectId={selectedObjectId}
        hideCeiling={!!hiddenWalls || hideRooflights}
        hiddenWalls={hiddenWalls}
        onObjectClick={onObjectClick}
        scene={setup}
        floor={floor}
        plan={plan}
        artworks={artworks}
        slug={slug}
        onMedia={onMedia}
        onArtworkClick={onArtworkClick}
      />
      <WallDisplays
        hiddenWalls={hiddenWalls}
        scene={setup}
        floor={floor}
        plan={plan}
        artist={artist}
        artworks={artworks}
        labels={showLabels ?? setup.experience?.labels ?? setup.schemaVersion >= 5}
        onSelect={onArtworkClick}
      />
      {surfaces
        .filter((r) => r.paving === 'original')
        .map((r) => (
          <Base3d
            key={r.x + ',' + r.z}
            width={r.width}
            height={r.depth}
            x={r.x + (r.width - width) / 2}
            z={r.z + (r.depth - height) / 2}
            floorTextureId={r.texture}
            onClick={floorClick}
          />
        ))}
      {plan.walls
        .filter((w) => !hiddenWalls?.has(w.id))
        .map((wall) => (
          <Wall3d
            key={wall.id}
            wall={wall}
            walls={walls}
            width={width}
            height={height}
            selected={Boolean(selectedWallIds[wall.id])}
            blockClicks={!!onFloorClick}
            onClick={onWallClick ? (event) => onWallClick(wall.id, event) : undefined}
          />
        ))}
      {setup.placements.map(
        (placement) =>
          walls[placement.wallId] &&
          !hiddenWalls?.has(placement.wallId) && (
            <ArtworkMesh
              onLoad={onMedia}
              lit={lit.has(placement.id)}
              slug={slug}
              key={placement.id}
              artwork={artworks[placement.artworkId]}
              lift={lifts.get(placement.id)}
              placement={placement}
              wall={walls[placement.wallId]}
              width={width}
              height={height}
              editing={editing}
              selected={selectedPlacementId === placement.id}
              onSelect={onArtworkClick ? () => onArtworkClick(placement.id) : undefined}
            />
          ),
      )}
    </RoomLighting.Provider>
  );
}
