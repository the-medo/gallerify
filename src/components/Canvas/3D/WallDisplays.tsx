import SurfaceMaterial from './SurfaceMaterial.tsx';
import { useMemo, useEffect } from 'react';
import { CanvasTexture, SRGBColorSpace } from 'three';
import type { DisplayArtwork } from '../../../lib/artwork.ts';
import type { ExhibitionScene } from '../../../lib/publication.ts';
import type { FloorPlan } from '../../../utils/floors.ts';
import { placementTransform } from '../../../utils/artworkGeometry.ts';
import { wallDisplays } from '../../../utils/displays.ts';

function landscape(c: CanvasRenderingContext2D, night: boolean) {
  const sky = c.createLinearGradient(0, 0, 0, 650);
  sky.addColorStop(0, night ? '#0c1538' : '#8bc2df');
  sky.addColorStop(0.85, night ? '#6578a0' : '#fff2cb');
  c.fillStyle = sky;
  c.fillRect(0, 0, 640, 760);
  c.fillStyle = '#fffae7';
  if (night)
    for (let i = 0; i < 67; i++)
      c.fillRect((i * 167) % 640, (i * 383) % 380, 2 + (i % 3), 2 + (i % 3));
  c.beginPath();
  c.arc(460, 220, 63, 0, 2 * Math.PI);
  c.fill();
  ['#879fac', '#627f87', '#496d5b', '#364f42'].forEach((color, i) => {
    c.fillStyle = night ? ['#414973', '#333c58', '#1d2c49', '#101e35'][i] : color;
    c.beginPath();
    c.moveTo(0, 760);
    for (let x = 0; x <= 640; x += 2) {
      const y =
        390 +
        i * 76 +
        50 * Math.cos(x / 128 + i * 3) +
        23 * Math.sin(x / 69 + i) +
        9 * Math.cos(x / 24 + i * 12);
      c.lineTo(x, y);
      if (i > 1 && x % 8 === 0) {
        const h = 30 + 22 * Math.sin(x * 5) + 14 * Math.cos(x * 7);
        c.lineTo(x + 7, y - h);
        c.lineTo(x + 12, y + 5);
      }
    }
    c.lineTo(640, 760);
    c.fill();
  });
}

function Surface({
  kind,
  night,
  title,
  text,
  quote,
  signature,
  font,
}: {
  kind: string;
  night: boolean;
  title: string;
  text: string;
  quote?: string;
  signature?: string;
  font: string;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas'),
      small = kind === 'plaque';
    canvas.width = small ? 384 : 640;
    canvas.height = small ? 182 : 760;
    const c = canvas.getContext('2d')!;
    if (kind === 'window') landscape(c, night);
    else {
      const pad = small ? 21 : 48,
        available = canvas.width - 2 * pad;
      c.fillStyle = '#fff9e9';
      c.fillRect(0, 0, canvas.width, canvas.height);
      c.fillStyle = '#a17441';
      c.fillRect(pad, pad, small ? 39 : 73, small ? 4 : 6);
      c.fillStyle = '#2e2923';
      const family =
        font === 'sans' ? 'Arial, sans-serif' : font === 'mono' ? 'monospace' : 'Georgia, serif';
      let y = pad + (small ? 13 : 29);
      c.textBaseline = 'top';
      const block = (words: string, size: number, weight: string, limit: number, face = family) => {
        if (!words) return;
        c.font = weight + ' ' + size + 'px ' + face;
        const lines: string[] = [];
        for (const paragraph of words.split('\n')) {
          let row = '';
          for (const word of paragraph.split(/\s+/)) {
            const next = row ? row + ' ' + word : word;
            if (row && c.measureText(next).width > available) {
              lines.push(row);
              row = word;
            } else row = next;
          }
          lines.push(row);
        }
        lines.slice(0, limit).forEach((line, i) => {
          c.fillText(
            line + (i === limit - 1 && lines.length > limit ? '…' : ''),
            pad,
            y,
            available,
          );
          y += Math.round(size * 1.25);
        });
        y += small ? 6 : 20;
      };
      block(title, small ? 32 : 39, 'bold', 2);
      block(text, small ? 22 : 21, 'normal', small ? (y > 90 ? 2 : 3) : 14);
      if (quote) block('“' + quote + '”', 20, 'italic', 5);
      if (signature) block(signature, 34, 'italic', 2, 'cursive');
    }
    const value = new CanvasTexture(canvas);
    value.colorSpace = SRGBColorSpace;
    value.anisotropy = 4;
    return value;
  }, [kind, title, text, quote, signature, font, night]);
  useEffect(() => () => texture.dispose(), [texture]);
  return (
    <meshBasicMaterial
      map={texture}
      color={night && kind !== 'window' ? '#abaab3' : 'white'}
      toneMapped={false}
    />
  );
}

export default function WallDisplays({
  scene,
  plan,
  floor,
  labels,
  artist,
  artworks,
  onSelect,
  hiddenWalls,
}: {
  scene: ExhibitionScene;
  plan: FloorPlan;
  floor: number;
  labels: boolean;
  artist?: string;
  artworks: Record<string, DisplayArtwork>;
  hiddenWalls?: Set<string>;
  onSelect?: (id: string) => void;
}) {
  const displays = useMemo(
    () => wallDisplays(scene, plan, floor, labels),
    [scene, plan, floor, labels],
  );
  const { width, height } = scene.dimensions;
  return (
    <>
      {displays.map(({ anchor, kind, title, text, quote, signature, work }, i) => {
        if (hiddenWalls?.has(anchor.wallId)) return null;
        const art = work && artworks[work.artworkId];
        const window = kind === 'window';
        const wall = plan.walls.find((w) => w.id === anchor.wallId)!;
        const transform = placementTransform(anchor, wall, width, height);
        const credit = scene.experience?.artist || artist;
        const detail = art
          ? [credit, [art.medium, art.year].filter((v) => v !== null && v !== '').join(' · ')]
              .filter(Boolean)
              .join('\n')
          : text;
        return (
          <group
            key={work?.id ?? kind + i}
            userData={{ plaque: work?.id }}
            {...transform}
            onClick={
              work && onSelect
                ? (e) => {
                    e.stopPropagation();
                    if (e.delta <= 5) onSelect(work.id);
                  }
                : undefined
            }
          >
            <mesh position={[0, 0, -0.006]}>
              <boxGeometry args={[anchor.width + 0.009, anchor.height + 0.009, 0.011]} />
              <SurfaceMaterial color="#a18356" />
            </mesh>
            <mesh>
              <planeGeometry args={[anchor.width, anchor.height]} />
              <Surface
                night={scene.lighting?.sun?.period === 'night'}
                kind={kind}
                title={art?.title ?? title ?? ''}
                text={detail ?? ''}
                quote={quote}
                signature={signature}
                font={scene.experience?.typography ?? 'serif'}
              />
            </mesh>
            {window && (
              <>
                {[-1, 0, 1].map((n) => (
                  <group key={n}>
                    <mesh position={[n * 0.69, 0, 0.03]}>
                      <boxGeometry args={[n ? 0.065 : 0.032, 1.51, 0.06]} />
                      <SurfaceMaterial color="#ede6d7" />
                    </mesh>
                    <mesh position={[0, n * 0.72, 0.034]}>
                      <boxGeometry args={[1.46, n ? 0.07 : 0.035, n === -1 ? 0.16 : 0.06]} />
                      <SurfaceMaterial color="#ede6d7" />
                    </mesh>
                  </group>
                ))}
              </>
            )}
          </group>
        );
      })}
    </>
  );
}
