import { useEffect, useState, useMemo } from 'react';
import {
  BoxGeometry,
  PlaneGeometry,
  MeshStandardMaterial,
  Object3D,
  SRGBColorSpace,
  Texture,
  TextureLoader,
} from 'three';
import {
  artworkMediaUrl,
  type DisplayArtwork,
  type ArtworkPlacement,
} from '../../../lib/artwork.ts';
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
  wall,
  width,
  height,
  selected,
  onSelect,
}: {
  onLoad?: (id: string, ready: boolean, failed?: boolean) => void;
  lit?: boolean;
  slug?: string;
  artwork?: DisplayArtwork;
  placement: ArtworkPlacement;
  wall: TWall;
  width: number;
  height: number;
  selected?: boolean;
  onSelect?: () => void;
}) {
  const [texture, setTexture] = useState<Texture | null>(null);
  const url = artwork ? artworkMediaUrl(artwork, 'scene', slug) : '';
  useEffect(() => {
    setTexture(null);
    onLoad?.(placement.id, false);
    if (!url) return;
    let cancelled = false;
    let loaded: Texture | undefined;
    new TextureLoader().load(
      url,
      (value) => {
        if (cancelled) {
          value.dispose();
          return;
        }
        loaded = value;
        value.colorSpace = SRGBColorSpace;
        setTexture(value);
        onLoad?.(placement.id, true);
      },
      undefined,
      () => {
        if (!cancelled) {
          setTexture(null);
          onLoad?.(placement.id, false, true);
        }
      },
    );
    return () => {
      cancelled = true;
      loaded?.dispose();
    };
  }, [url, onLoad, placement.id]);
  const transform = placementTransform(placement, wall, width, height);
  const aim = useMemo(() => new Object3D(), []);
  const frame = placement.frame;
  const outer = outerSize(placement);
  return (
    <group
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
            position={[0, 0.8, 0.7]}
            intensity={placement.spotlight.intensity}
            angle={placement.spotlight.beam}
            distance={4}
            penumbra={0.5}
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
      {!!frame?.mount && (
        <mesh
          dispose={null}
          geometry={mountPlane}
          material={mountMaterial}
          position={[0, 0, -0.002]}
          scale={[placement.width + 2 * frame.mount, placement.height + 2 * frame.mount, 1]}
        />
      )}
      <mesh>
        <planeGeometry args={[placement.width, placement.height]} />
        <meshStandardMaterial
          key={texture?.uuid ?? 'missing'}
          map={texture}
          color={texture ? '#ffffff' : '#a29d94'}
          roughness={1}
          transparent={Boolean(texture)}
        />
      </mesh>
      {selected && (
        <mesh position={[0, 0, -0.006 - (frame?.depth ?? 0)]}>
          <planeGeometry args={[outer.width + 0.025, outer.height + 0.025]} />
          <meshBasicMaterial color="#3154a3" />
        </mesh>
      )}
    </group>
  );
}
