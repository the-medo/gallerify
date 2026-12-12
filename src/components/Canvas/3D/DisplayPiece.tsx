import type { DisplayArtwork } from '../../../lib/artwork.ts';
import type { Furnishing } from '../../../lib/experience.ts';
import { useWorkTexture } from './useWorkTexture.ts';
import { Block } from './Parts.tsx';
import SurfaceMaterial from './SurfaceMaterial.tsx';

export type DisplayMedia = {
  artworks?: Record<string, DisplayArtwork>;
  slug?: string;
  onMedia?: (id: string, ready: boolean, failed?: boolean) => void;
  onArtworkClick?: (id: string) => void;
};
const mounts = {
  easel: [0.625, 0.88, 1.009, 0.143, -0.187],
  panel: [1.46, 1.55, 1.18, 0.047, 0],
  vitrine: [0.94, 0.52, 1.119, 0.05, 0],
  pedestal: [0.535, 0.53, 1.275, 0, 0],
};
export default function DisplayPiece({
  item,
  artworks,
  slug,
  onMedia,
}: { item: Furnishing } & DisplayMedia) {
  const art = artworks?.[item.artworkId!];
  const texture = useWorkTexture(art, slug, item.id, onMedia);
  const [maxWidth, maxHeight, y, z, angle] = mounts[item.kind as keyof typeof mounts];
  const ratio = art ? art.pixelWidth / art.pixelHeight : 1;
  const w = Math.min(maxWidth, maxHeight * ratio),
    h = w / ratio;
  const onStand = item.kind === 'pedestal' || item.kind === 'vitrine';
  const base = item.kind === 'pedestal' ? 0.97 : 0.81;
  return (
    <group position={[0, y, z]} rotation-x={angle} userData={{ displayArtwork: item.artworkId }}>
      {onStand && (
        <Block at={[0, (base - y) / 2, -0.019]} size={[0.034, y - base, 0.022]} color="#947139" />
      )}
      {item.kind !== 'easel' && (
        <Block at={[0, 0, 0.013]} size={[w + 0.04, h + 0.04, 0.034]} color="#453528" />
      )}
      <mesh position-z={0.032} receiveShadow>
        <planeGeometry args={[w, h]} />
        <SurfaceMaterial
          key={texture?.uuid ?? 'waiting'}
          color={texture ? 'white' : '#bbb3a8'}
          map={texture}
          roughness={0.87}
          emissive={item.glow ? 'white' : 'black'}
          emissiveMap={texture}
          emissiveIntensity={item.glow ?? 0}
        />
      </mesh>
    </group>
  );
}
