import { useWorkTexture } from './useWorkTexture.ts';
import SurfaceMaterial from './SurfaceMaterial.tsx';
import { useMemo, useRef, useLayoutEffect } from 'react';
import { type Group, BoxGeometry, PlaneGeometry, MeshStandardMaterial, Object3D } from 'three';
import { type DisplayArtwork, type ArtworkPlacement } from '../../../lib/artwork.ts';
import type { TWall } from '../../../utils/types.ts';
import { frameColors } from '../../../lib/studio.ts';
import { outerSize, placementTransform } from '../../../utils/artworkGeometry.ts';

// The four finish materials and unit meshes are shared across every placement and viewport.
const frameBox = new BoxGeometry(1, 1, 1),
  mountPlane = new PlaneGeometry(1, 1);
const frames = Object.fromEntries(
  Object.entries(frameColors).map(([name, color]) => [
    name,
    new MeshStandardMaterial({ color, roughness: 0.8 }),
  ]),
);
const mountMaterial = new MeshStandardMaterial({ color: '#f3eee3' });

export default function ArtworkMesh({
  onLoad,
  lit,
  artwork,
  slug,
  placement,
  lift = 0,
  wall,
  width,
  height,
  selected,
  editing,
  onSelect,
}: {
  onLoad?: (id: string, ready: boolean, failed?: boolean) => void;
  lit?: boolean;
  slug?: string;
  artwork?: DisplayArtwork;
  placement: ArtworkPlacement;
  lift?: number;
  wall: TWall;
  width: number;
  height: number;
  selected?: boolean;
  editing?: boolean;
  onSelect?: () => void;
}) {
  const texture = useWorkTexture(artwork, slug, placement.id, onLoad);
  const transform = placementTransform(placement, wall, width, height, lift);
  const root = useRef<Group>(null);
  // A corner drag scales only this group until the final geometry arrives.
  useLayoutEffect(() => {
    root.current?.scale.set(1, 1, 1);
  }, [placement]);
  const aim = useMemo(() => new Object3D(), []);
  const frame = placement.frame;
  const outer = outerSize(placement);
  return (
    <group
      ref={root}
      userData={{ placement: placement.id }}
      position={transform.position}
      rotation={transform.rotation}
      onClick={
        onSelect
          ? (event) => {
              event.stopPropagation();
              if (event.delta <= 5) onSelect();
            }
          : undefined
      }
    >
      {lit && placement.spotlight && (
        <>
          <primitive object={aim} />
          <spotLight
            target={aim}
            position={[
              0,
              Math.min(1.05, Math.max(0.3, (wall.height ?? 2.25) - placement.elevation - 0.15)),
              0.98,
            ]}
            intensity={placement.spotlight.intensity}
            angle={placement.spotlight.beam}
            distance={4}
            penumbra={0.68}
            color="#ffecd2"
          />
        </>
      )}
      {frame && frame.style !== 'none' && (
        <mesh
          dispose={null}
          geometry={frameBox}
          material={frames[frame.style]}
          position={[0, 0, -0.004 - frame.depth / 2]}
          scale={[outer.width, outer.height, Math.max(0.001, frame.depth)]}
        />
      )}
      {frame?.style === 'gold' &&
        frame.thickness > 0 &&
        [0.18, 0.74].map((k) => {
          const w = outer.width - frame.thickness * k * 2,
            h = outer.height - frame.thickness * k * 2;
          return (
            <group key={k}>
              {[-1, 1].map((n) => (
                <group key={n}>
                  <mesh position={[(n * w) / 2, 0, -0.002]}>
                    <boxGeometry args={[frame.thickness * 0.16, h, 0.012]} />
                    <SurfaceMaterial color="#ffdc84" metalness={0.3} />
                  </mesh>
                  <mesh position={[0, (n * h) / 2, -0.002]}>
                    <boxGeometry args={[w, frame.thickness * 0.16, 0.012]} />
                    <SurfaceMaterial color="#ffdc84" metalness={0.3} />
                  </mesh>
                </group>
              ))}
            </group>
          );
        })}
      {!!frame?.mount && (
        <mesh
          dispose={null}
          geometry={mountPlane}
          material={mountMaterial}
          position={[0, 0, -0.002]}
          scale={[placement.width + 2 * frame.mount, placement.height + 2 * frame.mount, 1]}
        />
      )}
      <mesh receiveShadow>
        <planeGeometry args={[placement.width, placement.height]} />
        <SurfaceMaterial
          key={texture?.uuid ?? 'missing'}
          map={texture}
          color={texture ? '#ffffff' : '#a29d94'}
          roughness={1}
          transparent={Boolean(texture)}
        />
      </mesh>
      {editing &&
        selected &&
        [-1, 1].flatMap((x) =>
          [-1, 1].map((y) => (
            <mesh
              userData={{ resize: true }}
              key={x + ',' + y}
              position={[(x * outer.width) / 2, (y * outer.height) / 2, 0.016]}
            >
              <sphereGeometry
                args={[
                  Math.max(0.035, Math.min(0.075, Math.min(outer.width, outer.height) * 0.065)),
                  16,
                  12,
                ]}
              />
              <meshBasicMaterial color="#3369e8" toneMapped={false} />
            </mesh>
          )),
        )}
      {selected && (
        <mesh position={[0, 0, -0.006 - (frame?.depth ?? 0)]}>
          <planeGeometry args={[outer.width + 0.025, outer.height + 0.025]} />
          <meshBasicMaterial color="#3154a3" />
        </mesh>
      )}
    </group>
  );
}
