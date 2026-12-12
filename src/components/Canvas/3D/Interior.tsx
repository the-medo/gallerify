import Fireside from './Fireside.tsx';
import DisplayPiece, { type DisplayMedia } from './DisplayPiece.tsx';
import ImportedModel from './ImportedModel.tsx';
import { Glow } from './glow.ts';
import Lamp from './Lamp.tsx';
import Model from './Models.tsx';
import { Block } from './Parts.tsx';
import { overhead } from '../../../lib/experience.ts';
import { models } from '../../../lib/models.ts';
import { rotationOf } from '../../../utils/furnishing.ts';
import SurfaceMaterial from './SurfaceMaterial.tsx';
import { useEffect, useMemo } from 'react';
import { CanvasTexture, CatmullRomCurve3, RepeatWrapping, SRGBColorSpace, Vector3 } from 'three';
import type { Experience, Furnishing } from '../../../lib/experience.ts';
import type { ExhibitionScene } from '../../../lib/publication.ts';
import { wallBasis } from '../../../utils/artworkGeometry.ts';
import { ceilingHeight, ceilingPanels, type FloorPlan } from '../../../utils/floors.ts';
import type { TWall } from '../../../utils/types.ts';

const oak = '#96623c',
  limestone = '#e6dac1',
  bronze = '#684b35';
export function Piece({
  item,
  height,
  illuminate = true,
  ...media
}: { item: Furnishing; height: number; illuminate?: boolean } & DisplayMedia) {
  return (
    <Glow.Provider value={item.glow ?? 0}>
      {item.kind === 'fireplace' || item.kind === 'candles' ? (
        <Fireside
          candles={item.kind === 'candles'}
          illuminate={illuminate}
          finish={item.finish ?? models[item.kind].finish}
        />
      ) : (
        <BasePiece item={item} height={height} />
      )}
      {item.modelId && <ImportedModel item={item} {...media} />}
      {item.artworkId && <DisplayPiece item={item} {...media} />}
    </Glow.Provider>
  );
}
function BasePiece({ item, height }: { item: Furnishing; height: number }) {
  if (item.lamp) return <Lamp item={item} height={height} />;
  const finish = item.finish ?? models[item.kind].finish;
  switch (item.kind) {
    case 'bench':
      return (
        <>
          {[-1, 1].map((n) => (
            <group key={n}>
              <Block at={[n * 0.57, 0.21, 0]} size={[0.085, 0.42, 0.465]} color={bronze} />
              <Block at={[n * 0.57, 0.022, 0]} size={[0.16, 0.045, 0.51]} color="#343332" />
            </group>
          ))}
          <Block at={[0, 0.3, 0]} size={[1.14, 0.085, 0.09]} color={oak} />
          {[-2, -1, 0, 1, 2].map((n) => (
            <Block
              key={n}
              at={[0, 0.447, n * 0.107]}
              size={[1.65, 0.07, 0.095]}
              color={item.finish ?? (n % 2 ? '#b97d4a' : finish)}
            />
          ))}
        </>
      );
    case 'column':
      return (
        <>
          <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.21, 0.245, height, 28]} />
            <SurfaceMaterial color={finish} flatShading />
          </mesh>
          {[0.085, height - 0.085].map((y) => (
            <Block key={y} at={[0, y, 0]} size={[0.635, 0.17, 0.635]} color={finish} />
          ))}
          {[0.19, height - 0.19].map((y) => (
            <mesh key={y} position={[0, y, 0]}>
              <cylinderGeometry args={[0.277, 0.277, 0.1, 32]} />
              <SurfaceMaterial color="#c9b797" />
            </mesh>
          ))}
        </>
      );
    case 'plant':
      return (
        <>
          <mesh position={[0, 0.25, 0]} castShadow>
            <cylinderGeometry args={[0.27, 0.18, 0.5, 32]} />
            <SurfaceMaterial color={finish} />
          </mesh>
          <mesh position={[0, 0.49, 0]}>
            <cylinderGeometry args={[0.238, 0.238, 0.03, 32]} />
            <SurfaceMaterial color="#422f20" />
          </mesh>
          <mesh position={[0, 0.485, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.26, 0.025, 8, 32]} />
            <SurfaceMaterial color={item.finish ?? '#db8760'} />
          </mesh>
          {Array.from({ length: 18 }, (_, i) => (
            <group key={i} position={[0, 0.45, 0]} rotation={[0, i * 2.4, 0]}>
              <group rotation={[0, 0, 0.2 + (i % 6) * 0.18]}>
                <mesh position={[0, 0.32, 0]} scale={[0.055, 0.33, 0.13]} castShadow>
                  <sphereGeometry args={[1, 10, 14]} />
                  <SurfaceMaterial color={['#345d38', '#58864e', '#77994e'][i % 3]} />
                </mesh>
              </group>
            </group>
          ))}
          <mesh position={[0, 0.97, 0]}>
            <cylinderGeometry args={[0.014, 0.028, 1, 8]} />
            <SurfaceMaterial color="#385b39" />
          </mesh>
          {Array.from({ length: 9 }, (_, i) => (
            <group key={i} position={[0, 0.84 + 0.072 * i, 0]} rotation={[0, i * 2.4, 0]}>
              <group rotation={[0, 0, 0.75 + i * 0.046]}>
                <mesh position={[0, 0.19, 0]} scale={[0.052, 0.215, 0.105]}>
                  <sphereGeometry args={[1, 10, 14]} />
                  <SurfaceMaterial color={i % 2 ? '#3b7045' : '#6a944b'} />
                </mesh>
              </group>
            </group>
          ))}
        </>
      );
    default:
      return <Model item={item} />;
    case 'sculpture':
    case 'pedestal':
      return (
        <>
          <Block
            at={[0, 0.455, 0]}
            size={[0.56, 0.91, 0.56]}
            color={item.kind === 'pedestal' ? finish : '#f0ede4'}
          />
          <Block at={[0, 0.024, 0]} size={[0.59, 0.048, 0.59]} color={bronze} />
          <Block at={[0, 0.94, 0]} size={[0.62, 0.06, 0.62]} color={limestone} />
          {item.kind === 'sculpture' && (
            <>
              <Block at={[0, 1.02, 0]} size={[0.34, 0.1, 0.34]} color="#302d28" />
              <mesh position={[0, 1.415, 0]} rotation={[0.4, 0.03, 0.35]} castShadow>
                <torusKnotGeometry args={[0.215, 0.065, 112, 12, 2, 3]} />
                <SurfaceMaterial color={finish} metalness={0.4} roughness={0.26} />
              </mesh>
            </>
          )}
        </>
      );
  }
}
function Ceiling({
  scene,
  plan,
  floor,
  top,
}: {
  scene: ExhibitionScene;
  plan: FloorPlan;
  floor: number;
  top: number;
}) {
  const { width, height } = scene.dimensions;
  const stair = scene.upperFloors?.[floor]?.stair;
  const night = scene.lighting?.sun?.period === 'night';
  const custom = scene.architecture?.rooflights?.some((r) => r.floor === floor);
  const daylight = scene.experience?.ceiling === 'skylight' && !stair && !custom;
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 512;
    const c = canvas.getContext('2d')!;
    c.fillStyle = '#cec8bc';
    c.fillRect(0, 0, 512, 512);
    c.fillStyle = '#f0eadf';
    c.fillRect(3, 3, 506, 506);
    c.fillStyle = '#d2cabd';
    c.fillRect(24, 24, 464, 464);
    c.fillStyle = daylight ? '#a1a8a7' : '#ebe6dc';
    c.fillRect(31, 31, 450, 450);
    if (daylight) {
      const light = c.createLinearGradient(0, 0, 0, 480);
      light.addColorStop(0, night ? '#182347' : '#bcdcef');
      light.addColorStop(1, night ? '#506688' : '#fbfff8');
      c.fillStyle = light;
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 2; j++) c.fillRect(36 + i * 148, 36 + j * 222, 144, 218);
    } else {
      c.fillStyle = '#fffef3';
      c.fillRect(166, 246, 180, 20);
    }
    const value = new CanvasTexture(canvas);
    value.colorSpace = SRGBColorSpace;
    value.wrapS = value.wrapT = RepeatWrapping;
    value.repeat.set(Math.max(1, Math.round(width / 3)), Math.max(1, Math.round(height / 3)));
    return value;
  }, [width, height, daylight, night]);
  useEffect(() => () => texture.dispose(), [texture]);
  // Downward faces keep the overhead editor view open. The next staircase cuts through the ceiling.
  return (
    <>
      {ceilingPanels(scene, floor).map((r, i) => (
        <mesh
          key={i}
          userData={{ ceiling: true }}
          castShadow={!!custom || !!scene.architecture?.courtyards.some((c) => c.floor === floor)}
          rotation={[Math.PI / 2, 0, 0]}
          position={[r.x + (r.width - width) / 2, top, r.z + (r.depth - height) / 2]}
        >
          <planeGeometry
            args={[r.width, r.depth]}
            onUpdate={(g) => {
              const { position, uv } = g.attributes;
              for (let j = 0; j < position.count; j++)
                uv.setXY(
                  j,
                  (r.x + r.width / 2 + position.getX(j)) / width,
                  (r.z + r.depth / 2 + position.getY(j)) / height,
                );
              uv.needsUpdate = true;
            }}
          />
          <meshBasicMaterial map={texture} color={night ? '#9998a9' : 'white'} toneMapped={false} />
        </mesh>
      ))}
      {scene.architecture?.courtyards
        .filter((c) => c.floor === floor)
        .map((c) => (
          <group
            key={c.id}
            position={[c.x + (c.width - width) / 2, top - 0.045, c.z + (c.depth - height) / 2]}
          >
            {[-1, 1].map((side) => (
              <group key={side}>
                <Block
                  at={[side * (c.width / 2 + 0.04), 0, 0]}
                  size={[0.08, 0.09, c.depth]}
                  color="#ab906c"
                />
                <Block
                  at={[0, 0, side * (c.depth / 2 + 0.04)]}
                  size={[c.width + 0.16, 0.09, 0.08]}
                  color="#ab906c"
                />
              </group>
            ))}
          </group>
        ))}
      {plan.walls.map((w) => {
        const { start: a, end: b } = w.line,
          t = wallBasis(w);
        const h = w.height ?? 2.25;
        if (
          h >= top ||
          !(
            (a.x === b.x && (a.x === 0 || a.x === width)) ||
            (a.y === b.y && (a.y === 0 || a.y === height))
          )
        )
          return null;
        if (w.openings?.length) return null;
        return (
          <group
            key={w.id}
            position={[(a.x + b.x - width) / 2, (h + top) / 2, (a.y + b.y - height) / 2]}
            rotation={[0, -Math.atan2(t.z, t.x), 0]}
          >
            <Block at={[0, 0, 0]} size={[t.length, top - h, w.thickness ?? 0.25]} color="#dfd5c7" />
          </group>
        );
      })}
    </>
  );
}
function Portal({
  wall,
  mode,
  width,
  height,
}: {
  wall: TWall;
  mode: Experience['portals'];
  width: number;
  height: number;
}) {
  const t = wallBasis(wall),
    top = wall.height ?? 2.25;
  if (top < 2 || !wall.openings?.length) return null;
  return (
    <>
      {wall.openings.map(({ start, end }) => {
        const u = (start + end) / 2,
          span = end - start,
          depth = (wall.thickness ?? 0.25) + 0.04;
        const rise = mode === 'arch' ? Math.min(top - 1.94, 0.5) : 0,
          h = top - rise - 0.06;
        const path = new CatmullRomCurve3(
          Array.from(
            { length: 17 },
            (_, i) =>
              new Vector3(
                (Math.cos((Math.PI * i) / 16) * span) / 2,
                h + rise * Math.sin((Math.PI * i) / 16),
                0,
              ),
          ),
        );
        return (
          <group
            key={start}
            position={[
              wall.line.start.x + t.x * u - width / 2,
              0,
              wall.line.start.y + t.z * u - height / 2,
            ]}
            rotation={[0, -Math.atan2(t.z, t.x), 0]}
          >
            {[-1, 1].map((n) => (
              <group key={n}>
                <Block
                  at={[n * (span / 2 + 0.033), h / 2, 0]}
                  size={[0.069, h, depth]}
                  color={oak}
                />
                {rise > 0 && (
                  <mesh position={[0, 0, n * (depth / 2 - 0.025)]}>
                    <tubeGeometry args={[path, 32, 0.039, 8, false]} />
                    <SurfaceMaterial color={oak} />
                  </mesh>
                )}
              </group>
            ))}
            {!rise && <Block at={[0, h, 0]} size={[span + 0.14, 0.12, depth]} color={oak} />}
          </group>
        );
      })}
    </>
  );
}

export default function Interior({
  scene,
  plan,
  floor,
  onObjectClick,
  selectedObjectId,
  hideCeiling,
  hiddenWalls,
  ...media
}: {
  scene: ExhibitionScene;
  plan: FloorPlan;
  floor: number;
  selectedObjectId?: string | null;
  onObjectClick?: (id: string) => void;
  hideCeiling?: boolean;
  hiddenWalls?: Set<string>;
} & DisplayMedia) {
  const exp = scene.experience;
  const court =
    scene.architecture?.courtyards.some((c) => c.floor === floor) ||
    scene.architecture?.rooflights?.some((r) => r.floor === floor);
  if (!exp && !court) return null;
  const { width, height } = scene.dimensions,
    top = ceilingHeight(plan);
  const flames = exp?.objects
    .filter((o) => !o.hidden && (o.kind === 'fireplace' || o.kind === 'candles'))
    .slice(0, 4);
  return (
    <group onClick={(e) => e.stopPropagation()}>
      {exp?.objects
        .filter((o) => !o.hidden && o.floor === floor)
        .map((o) => (
          <group
            key={o.id}
            userData={{ furnishing: o.id }}
            onClick={
              onObjectClick || (o.artworkId && media.onArtworkClick)
                ? (e) => {
                    e.stopPropagation();
                    if (e.delta < 6) (onObjectClick ?? media.onArtworkClick)?.(o.id);
                  }
                : undefined
            }
            position={[o.x - width / 2, o.lift ?? 0, o.z - height / 2]}
            rotation-y={rotationOf(o)}
            scale={o.scale ?? 1}
          >
            {selectedObjectId === o.id && (
              <mesh
                raycast={() => null}
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, (0.025 - (o.lift ?? 0)) / (o.scale ?? 1), 0]}
                scale={[models[o.kind].size[0] / 2 + 0.17, models[o.kind].size[1] / 2 + 0.17, 1]}
              >
                <ringGeometry args={[0.94, 1, 64]} />
                <meshBasicMaterial color="#3369e8" toneMapped={false} depthWrite={false} />
              </mesh>
            )}
            <Piece item={o} illuminate={flames?.includes(o)} height={top} {...media} />
            {!overhead(o.kind) && !o.lift && o.kind !== 'custom' && (
              <mesh
                rotation={[-Math.PI / 2, 0, 0]}
                position={[0, 0.003, 0]}
                scale={[models[o.kind].size[0] * 0.49, models[o.kind].size[1] * 0.48, 1]}
              >
                <circleGeometry args={[1, 32]} />
                <meshBasicMaterial color="#4d371e" transparent opacity={0.13} depthWrite={false} />
              </mesh>
            )}
          </group>
        ))}
      {!hideCeiling && (court || exp?.ceiling !== 'open') && (
        <Ceiling scene={scene} plan={plan} floor={floor} top={top} />
      )}
      {exp &&
        exp.portals !== 'none' &&
        plan.walls
          .filter((w) => !hiddenWalls?.has(w.id))
          .map((w) => (
            <Portal key={w.id} wall={w} mode={exp.portals} width={width} height={height} />
          ))}
    </group>
  );
}
