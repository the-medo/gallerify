import { useEffect, useMemo } from 'react';
import { CanvasTexture, DoubleSide, RepeatWrapping, SRGBColorSpace } from 'three';
import type { FinishScheme, Rug } from '../../../lib/interiors.ts';
import type { Rect } from '../../../utils/floors.ts';
import type { ThreeEvent } from '@react-three/fiber';
import SurfaceMaterial from './SurfaceMaterial.tsx';

type Pattern = Exclude<FinishScheme['paving'], 'original'>;
function cloth(size: number) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  return canvas.getContext('2d')!;
}
function seeded(seed = 7151) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
function grain(c: CanvasRenderingContext2D, strength: number, woven = false) {
  const n = c.canvas.width,
    pixels = c.getImageData(0, 0, n, n),
    random = seeded();
  for (let i = 0; i < pixels.data.length; i += 4) {
    const thread = woven ? (((i / 4 + Math.floor(i / 4 / n)) % 2) - 0.5) * 16 : 0;
    const value = (random() - 0.5) * strength + thread;
    for (let j = i; j < i + 3; j++) pixels.data[j] += value;
  }
  c.putImageData(pixels, 0, 0);
  const texture = new CanvasTexture(c.canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}
function floorMap(pattern: Pattern) {
  const c = cloth(1024),
    random = seeded();
  c.fillStyle = '#665746';
  c.fillRect(0, 0, 1024, 1024);
  if (pattern === 'parquet') {
    // A repeat spans two pairs of four-to-one staves. Pieces crossing the
    // texture edge use the same local seed at both ends.
    for (let row = -4; row < 16; row++)
      for (let col = -8; col < 16; col++) {
        if ((col + row) % 8 !== 0) continue;
        for (const vertical of [false, true]) {
          const noise = seeded(
            281 + ((col + 16) % 16) * 887 + ((row + 16) % 16) * 4789 + (vertical ? 731 : 0),
          );
          c.save();
          c.translate(col * 64, row * 64);
          if (vertical) {
            c.translate(320, 0);
            c.rotate(Math.PI / 2);
          }
          c.fillStyle = 'hsl(' + (26 + noise() * 7) + ',44%,' + (42 + noise() * 21) + '%)';
          c.fillRect(0.65, 0.65, 254.7, 62.7);
          for (let i = 0; i < 130; i++) {
            const x = noise() * 300 - 60,
              y = noise() * 62 + 1;
            c.strokeStyle = noise() < 0.5 ? '#592b111f' : '#ffeeb324';
            c.lineWidth = noise() * 1.7;
            c.beginPath();
            c.moveTo(x, y);
            c.quadraticCurveTo(x + 55, y + noise() * 4 - 2, x + noise() * 220, y);
            c.stroke();
          }
          c.strokeStyle = '#ffdf9880';
          c.strokeRect(1, 1, 254, 62);
          c.restore();
        }
      }
  } else if (pattern === 'terrazzo') {
    c.fillStyle = '#d9d0c0';
    c.fillRect(0, 0, 1024, 1024);
    const chips = ['#eeeae1', '#f5ede2', '#b28d74', '#c5b7a9', '#72584a', '#43514d'];
    for (let i = 0; i < 13000; i++) {
      const x = random() * 1024,
        y = random() * 1024,
        r = 1 + Math.pow(random(), 3) * 8;
      c.beginPath();
      for (let j = 0; j < 6; j++) {
        const a = (j * Math.PI) / 3,
          rad = (0.45 + random() * 0.55) * r;
        c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
      }
      c.fillStyle = chips[Math.floor(random() ** 1.5 * chips.length)];
      c.fill();
    }
  } else {
    const check = pattern === 'checker';
    for (let row = 0; row < 4; row++)
      for (let col = 0; col < (check ? 4 : 2); col++) {
        const w = check ? 256 : 512,
          dark = check && (row + col) % 2;
        c.save();
        c.translate(col * w, row * 256);
        c.beginPath();
        c.rect(1, 1, w - 2, 254);
        c.clip();
        c.fillStyle = dark
          ? '#454949'
          : check
          ? '#eee8d7'
          : 'hsl(35,38%,' + (74 + random() * 11) + '%)';
        c.fillRect(0, 0, w, 256);
        for (let j = 0; j < (check ? 42 : 145); j++) {
          let y = random() * 420 - 110;
          c.beginPath();
          c.moveTo(0, y);
          for (let k = 0; k < w; k += 6) {
            y += (random() - 0.5) * (check ? 12 : 2) + (check ? 2 : 0.1);
            c.lineTo(k, y);
          }
          c.lineWidth = random() ** 3 * 10 + 0.6;
          c.strokeStyle = random() < 0.52 ? '#fff9e516' : '#4839300b';
          c.stroke();
        }
        c.restore();
      }
  }
  const map = grain(c, pattern === 'parquet' ? 24 : 16);
  map.wrapS = map.wrapT = RepeatWrapping;
  map.repeat.setScalar(1 / (pattern === 'terrazzo' ? 1.5 : 2.4));
  map.rotation = pattern === 'checker' || pattern === 'parquet' ? Math.PI / 4 : 0;
  return map;
}

export function PatternFloor({
  areas,
  pattern,
  onClick,
}: {
  areas: Rect[];
  pattern: Pattern;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const map = useMemo(() => floorMap(pattern), [pattern]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <>
      {areas.map(({ x, z, width, depth }, i) => (
        <mesh
          key={[x, z, width, depth, i].join('/')}
          rotation-x={-Math.PI / 2}
          position={[x + width / 2, 0, z + depth / 2]}
          receiveShadow
          onClick={onClick}
          userData={{ paving: pattern }}
        >
          <planeGeometry
            args={[width, depth]}
            onUpdate={(g) => {
              const { uv, position } = g.attributes;
              for (let j = 0; j < uv.count; j++)
                uv.setXY(j, x + width / 2 + position.getX(j), -z - depth / 2 + position.getY(j));
              uv.needsUpdate = true;
            }}
          />
          <SurfaceMaterial
            side={DoubleSide}
            map={map}
            roughness={pattern === 'checker' ? 0.36 : 0.69}
          />
        </mesh>
      ))}
    </>
  );
}
function textile(color: string, thread: string, pattern: Rug['pattern']) {
  const n = 640,
    c = cloth(n);
  c.fillStyle = color;
  c.fillRect(0, 0, n, n);
  c.strokeStyle = c.fillStyle = thread;
  function border(inset: number, line: number) {
    c.lineWidth = line;
    c.strokeRect(inset, inset, n - 2 * inset, n - 2 * inset);
  }
  function star(x: number, y: number, r: number, points: number, fill: string) {
    c.beginPath();
    for (let i = 0; i < points * 2; i++) {
      const a = (i * Math.PI) / points,
        rad = (i % 2 ? 0.65 : 1) * r;
      c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    }
    c.fillStyle = fill;
    c.fill();
  }
  border(5, 6);
  border(16, 3);
  border(48, 4);
  if (pattern === 'medallion') {
    for (let side = 0; side < 4; side++) {
      for (let i = 0; i < 18; i++) star(48 + i * 32, 32, 12, 4, thread);
      star(123, 123, 65, 8, thread);
      star(123, 123, 48, 8, color);
      star(123, 123, 32, 4, thread);
      c.translate(n, 0);
      c.rotate(Math.PI / 2);
    }
    for (const [i, r] of [250, 228, 190, 154, 123, 74, 38].entries())
      star(320, 320, r, i < 2 ? 12 : 8, i % 2 ? color : thread);
  } else if (pattern === 'stripe') {
    for (let j = 0; j < 5; j++)
      for (let i = 0; i < 5; i++) {
        const x = i * 106 + 108,
          y = j * 106 + 108;
        for (const [k, r] of [52, 38, 23].entries()) star(x, y, r, 4, k === 1 ? color : thread);
      }
  } else if (pattern === 'arches') {
    c.save();
    c.beginPath();
    c.rect(53, 53, 534, 534);
    c.clip();
    for (let j = 0; j < 2; j++) {
      for (let i = 0; i < 9; i++) {
        c.beginPath();
        c.arc(53, 53, 40 + i * 42, 0, Math.PI / 2);
        c.lineWidth = 20;
        c.stroke();
      }
      c.translate(n, n);
      c.rotate(Math.PI);
    }
    c.restore();
  } else {
    border(69, 12);
    border(84, 3);
  }
  const rand = seeded();
  for (let i = 0; i < n; i++) {
    c.fillStyle = rand() < 0.5 ? '#00000012' : '#ffffff1a';
    c.fillRect(0, i, n, 1);
  }
  return grain(c, 43, true);
}
export function FloorRug({
  rug,
  onClick,
}: {
  rug: Rug;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const { color, thread, pattern, x, z, width, depth, angle } = rug;
  const map = useMemo(() => textile(color, thread, pattern), [color, thread, pattern]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <mesh
      position={[x, 0.003, z]}
      rotation-y={(angle * Math.PI) / 180}
      receiveShadow
      userData={{ rug: rug.id }}
      onClick={onClick}
    >
      <boxGeometry args={[width, 0.006, depth]} />
      <SurfaceMaterial map={map} roughness={1} />
    </mesh>
  );
}
