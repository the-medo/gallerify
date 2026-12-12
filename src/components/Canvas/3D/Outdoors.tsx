import { useWorkTexture } from './useWorkTexture.ts';
import type { DisplayArtwork } from '../../../lib/artwork.ts';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useLayoutEffect } from 'react';
import {
  Color,
  Group,
  InstancedMesh,
  Object3D,
  BufferGeometry,
  Float32BufferAttribute,
  BackSide,
  CanvasTexture,
  DoubleSide,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import type { Courtyard } from '../../../utils/architecture.ts';

function canvas(width: number, height: number) {
  const element = document.createElement('canvas');
  element.width = width;
  element.height = height;
  return element.getContext('2d')!;
}
function seeded() {
  let seed = 812;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

// A continuous view beyond the building, shared by every aperture.
export function Horizon({
  night,
  panorama,
  onMedia,
  rotation = 0,
  slug,
  width,
  height,
}: {
  night: boolean;
  panorama?: DisplayArtwork;
  onMedia?: (id: string, ready: boolean, failed?: boolean) => void;
  rotation?: number;
  slug?: string;
  width: number;
  height: number;
}) {
  const photo = useWorkTexture(panorama, slug, 'panorama', panorama ? onMedia : undefined);
  const map = useMemo(() => {
    const w = 4096,
      h = 2048;
    const c = canvas(w, h),
      random = seeded();
    const sky = c.createLinearGradient(0, 0, 0, h / 2);
    sky.addColorStop(0, night ? '#070e26' : '#3971a9');
    sky.addColorStop(0.78, night ? '#17254b' : '#9bc7e4');
    sky.addColorStop(1, night ? '#48456b' : '#fff1c8');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    if (night) {
      c.fillStyle = '#fffbda';
      for (let i = 0; i < 2400; i++) c.fillRect(random() * w, random() * 980, 1.4, 1.4);
    }
    const colors = night
      ? ['#39415a', '#293857', '#1b2a46', '#17233b']
      : ['#b2bcc2', '#839e9a', '#678276', '#849260'];
    colors.forEach((color, i) => {
      c.fillStyle = color;
      c.beginPath();
      c.moveTo(0, h);
      for (let x = 0; x <= w; x += 2) {
        const angle = (x * Math.PI * 2) / w;
        const y =
          992 +
          i * 14 +
          Math.sin(angle * 7 + i) * 11 +
          Math.sin(angle * 13 - i) * 9 +
          Math.sin(angle * 29 + 2 * i) * 4;
        c.lineTo(x, y + random() * 3);
      }
      c.lineTo(w, h);
      c.fill();
    });
    const grass = c.createLinearGradient(0, 1070, 0, 1400);
    grass.addColorStop(0, night ? '#1a243600' : '#98a16d00');
    grass.addColorStop(1, night ? '#111629' : '#eae2d2');
    c.fillStyle = grass;
    c.fillRect(0, 1070, w, h);
    const texture = new CanvasTexture(c.canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
  }, [night]);
  useEffect(() => () => map.dispose(), [map]);
  return (
    <>
      {!photo && <Grove width={width} height={height} />}
      <mesh
        name="Horizon"
        rotation-y={(rotation * Math.PI) / 180}
        userData={{ sky: true, panorama: photo ? panorama?.id : undefined }}
        renderOrder={-1}
        raycast={() => null}
      >
        <sphereGeometry args={[95, 64, 32]} />
        <meshBasicMaterial
          side={BackSide}
          map={photo ?? map}
          color={photo && night ? '#54628c' : '#ffffff'}
          toneMapped={false}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}

// Real trees outside the shell give window views parallax. Hide the grounds
// while orbiting above the model so they cannot obscure the plan.
function Grove({ width, height }: { width: number; height: number }) {
  const grove = useRef<Group>(null!),
    trees = useRef<InstancedMesh>(null!),
    trunks = useRef<InstancedMesh>(null!);
  const count = 82;
  useLayoutEffect(() => {
    const random = seeded();
    const dummy = new Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i * 2 * Math.PI) / count;
      const r = Math.hypot(width, height) / 2 + 7 + random() * 15;
      const h = 1.6 + random() * 3.2;
      const size = 0.28 + random() * 0.72;
      dummy.position.set(r * Math.cos(a), 0.38, r * Math.sin(a));
      dummy.scale.set(0.06, 0.84, 0.06);
      dummy.updateMatrix();
      trunks.current.setMatrixAt(i, dummy.matrix);
      dummy.position.y = 0.55 + h / 2;
      dummy.scale.set(size, h / 2, size);
      dummy.rotation.y = a;
      dummy.updateMatrix();
      trees.current.setMatrixAt(i, dummy.matrix);
      trees.current.setColorAt(
        i,
        new Color().setHSL(
          0.22 + random() * 0.14,
          0.22 + random() * 0.16,
          0.075 + random() * 0.075,
        ),
      );
    }
    trees.current.instanceMatrix.needsUpdate = trunks.current.instanceMatrix.needsUpdate = true;
    trees.current.instanceColor!.needsUpdate = true;
    trees.current.computeBoundingSphere();
    trunks.current.computeBoundingSphere();
  }, [width, height]);
  useFrame(({ camera }) => {
    grove.current.visible =
      Math.abs(camera.position.x) <= width / 2 + 0.4 &&
      Math.abs(camera.position.z) <= height / 2 + 0.4;
  });
  return (
    <group ref={grove}>
      <mesh position={[0, -0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
        <circleGeometry args={[80, 48]} />
        <meshStandardMaterial color="#a6af79" roughness={1} />
      </mesh>
      <instancedMesh ref={trunks} args={[undefined, undefined, count]} raycast={() => null}>
        <cylinderGeometry args={[0.8, 1, 1, 6]} />
        <meshStandardMaterial color="#5e4936" />
      </instancedMesh>
      <instancedMesh ref={trees} args={[undefined, undefined, count]} raycast={() => null}>
        <icosahedronGeometry args={[1, 2]} />
        <meshStandardMaterial flatShading roughness={1} />
      </instancedMesh>
    </group>
  );
}

// Batch the low planting into one mesh. Keep the centre path and both ends clear.
function Planting({ width, depth }: { width: number; depth: number }) {
  const geometry = useMemo(() => {
    const random = seeded();
    const positions: number[] = [],
      colors: number[] = [];
    const count = Math.max(2, Math.round((depth - 0.4) * 7));
    const greens = ['#667645', '#829647', '#a2aa63', '#435d3d', '#536c46'].map(
      (hex) => new Color(hex),
    );
    const bloom = new Color('#d6b3e4');
    for (const side of [-1, 1])
      for (let i = 0; i < count; i++) {
        const z = ((i + 0.5) / count - 0.5) * (depth - 0.4),
          x = side * (width / 2 - 0.18 - random() * 0.16);
        const h = 0.16 + random() * 0.22;
        for (let j = 0; j < 30; j++) {
          const a = random() * Math.PI * 2,
            dx = Math.sin(a),
            dz = Math.cos(a);
          const length = 0.04 + random() * 0.155;
          const flower = j < 3 && i % 4 !== 0;
          const tip = flower ? h + random() * 0.09 : h * (0.5 + random() * 0.45);
          const green = greens[Math.floor(random() * greens.length)];
          const d = flower ? 0.008 : 0.018;
          const start = [x, 0.002, z];
          const left = [
            x + length * dx * 0.45 - d * dz,
            tip * 0.62,
            z + length * dz * 0.45 + d * dx,
          ];
          const right = [
            x + length * dx * 0.45 + d * dz,
            tip * 0.62,
            z + length * dz * 0.45 - d * dx,
          ];
          const end = [x + length * dx, tip, z + length * dz];
          positions.push(...start, ...left, ...right, ...left, ...end, ...right);
          const rgb = green.toArray();
          colors.push(
            ...green.clone().multiplyScalar(0.35).toArray(),
            ...rgb,
            ...rgb,
            ...rgb,
            ...green.clone().multiplyScalar(1.6).toArray(),
            ...rgb,
          );
          if (flower) {
            const [u, v, w] = end;
            positions.push(
              u - 0.018 * dz,
              v,
              w + 0.018 * dx,
              u + 0.018 * dz,
              v,
              w - 0.018 * dx,
              u + dx * 0.025,
              v + 0.08,
              w + dz * 0.025,
            );
            colors.push(...bloom.toArray(), ...bloom.toArray(), 1, 0.91, 0.94);
          }
        }
      }
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(positions, 3));
    geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, [width, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} castShadow receiveShadow raycast={() => null}>
      <meshStandardMaterial side={DoubleSide} vertexColors roughness={1} />
    </mesh>
  );
}
export function CourtGround({
  court,
  onClick,
}: {
  court: Courtyard;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const { x, z, width, depth, finish } = court;
  const lawn = finish === 'garden';
  const map = useMemo(() => {
    const c = canvas(512, 512),
      random = seeded();
    c.fillStyle = lawn ? '#849353' : '#897b68';
    c.fillRect(0, 0, 512, 512);
    if (!lawn)
      for (let j = 0; j < 4; j++)
        for (let i = -1; i < 2; i++) {
          c.fillStyle = ['#ccc3ac', '#ded4bc', '#c4b598', '#d6c6ab'][Math.floor(random() * 4)];
          c.fillRect(2 + i * 256 + (j % 2) * 128, 2 + j * 128, 252, 124);
        }
    for (let i = 0; i < 60000; i++) {
      c.fillStyle = lawn ? (i % 2 ? '#31492e66' : '#e6d38466') : i % 2 ? '#59452d24' : '#ffffff42';
      c.fillRect(random() * 512, random() * 512, 1 + random() * 2, lawn ? 6 : 1);
    }
    const texture = new CanvasTexture(c.canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.wrapS = texture.wrapT = RepeatWrapping;
    texture.repeat.set(width / 1.6, depth / 1.6);
    return texture;
  }, [lawn, width, depth]);
  useEffect(() => () => map.dispose(), [map]);
  const count = Math.max(1, Math.floor(depth / 0.64));
  return (
    <group
      position={[x + width / 2, 0, z + depth / 2]}
      onClick={onClick}
      userData={{ courtyard: court.id }}
    >
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[width, depth]} />
        <meshStandardMaterial side={DoubleSide} map={map} roughness={1} />
      </mesh>
      {lawn && width >= 2.2 && <Planting width={width} depth={depth} />}
      {lawn &&
        Array.from({ length: count }, (_, i) => (
          <mesh key={i} position={[0, 0.006, depth * ((i + 0.5) / count - 0.5)]} receiveShadow>
            <boxGeometry args={[Math.min(1.05, width * 0.68), 0.012, depth / count - 0.08]} />
            <meshStandardMaterial color={i % 2 ? '#ccc0a7' : '#dad1bc'} />
          </mesh>
        ))}
    </group>
  );
}
