import { Glazing } from './Architecture.tsx';
import { RoomLighting } from './roomLighting.ts';
import { useContext, useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { type ThreeEvent, useLoader, useThree } from '@react-three/fiber';
import type { Finish, TWall, WallMap } from '../../../utils/types.ts';
import { getTexture, wallTextureMap, WALL_TEXTURE_SIZE } from '../../../utils/textures.ts';
import { wallPanels, WALL_THICKNESS } from '../../../utils/wallGeometry.ts';
import { wallBasis } from '../../../utils/artworkGeometry.ts';

export default function Wall3d({
  wall,
  walls,
  width,
  height,
  selected = false,
  blockClicks = false,
  onClick,
}: {
  wall: TWall;
  walls: WallMap;
  width: number;
  height: number;
  selected?: boolean;
  blockClicks?: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const [hover, setHover] = useState(false);
  const field = useContext(RoomLighting);
  const gl = useThree((s) => s.gl);
  const finishes = useMemo(
    () => [
      { textureId: wall.textureId },
      wall.front ?? { textureId: wall.textureId },
      wall.back ?? { textureId: wall.textureId },
    ],
    [wall],
  );
  const textures = useLoader(
    THREE.TextureLoader,
    finishes.map((f) =>
      getTexture(wallTextureMap, 'textureId' in f ? f.textureId : wall.textureId),
    ),
  );
  const materials = useMemo(
    () =>
      finishes.map((finish: Finish, i) => {
        const map = 'color' in finish ? null : textures[i];
        if (map) {
          map.wrapS = map.wrapT = THREE.RepeatWrapping;
          map.colorSpace = THREE.SRGBColorSpace;
          map.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
        }
        const color = new THREE.Color('color' in finish ? finish.color : '#ffffff').multiplyScalar(
          onClick ? (selected ? 0.8 : 1) * (hover ? 0.85 : 1) : 1,
        );
        const material = new THREE.MeshStandardMaterial({ map, color, roughness: 1 });
        if (field) material.onBeforeCompile = field.apply;
        return material;
      }),
    [finishes, textures, gl, selected, hover, onClick, field],
  );
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  const segments = useMemo(() => {
    const tangent = wallBasis(wall),
      rotation = -Math.atan2(tangent.z, tangent.x);
    const thickness = wall.thickness ?? WALL_THICKNESS;
    if (wall.glass) return [];
    return wallPanels(wall, walls).map(({ start, end, bottom, top }) => {
      const mid = (start + end) / 2,
        x = wall.line.start.x + tangent.x * mid - width / 2,
        z = wall.line.start.y + tangent.z * mid - height / 2;
      const geo = new THREE.BoxGeometry(end - start, top - bottom, thickness);
      const attrs = geo.attributes,
        pos = new THREE.Vector3(),
        n = new THREE.Vector3();
      const transform = new THREE.Matrix4()
        .makeRotationY(rotation)
        .setPosition(x, (top + bottom) / 2, z);
      for (let i = 0; i < attrs.position.count; i++) {
        pos.fromBufferAttribute(attrs.position, i).applyMatrix4(transform);
        n.fromBufferAttribute(attrs.normal, i).transformDirection(transform);
        attrs.uv.setXY(
          i,
          (Math.abs(n.x) > 0.5 ? pos.z : pos.x) / WALL_TEXTURE_SIZE,
          (Math.abs(n.y) > 0.5 ? pos.z : pos.y) / WALL_TEXTURE_SIZE,
        );
      }
      // BoxGeometry assigns +Z / -Z to groups four and five.
      if (wall.front || wall.back)
        geo.groups.forEach((g) => {
          g.materialIndex = g.materialIndex === 4 ? 1 : g.materialIndex === 5 ? 2 : 0;
        });
      return { geo, x, z, y: (top + bottom) / 2, rotation };
    });
  }, [wall, walls, width, height]);
  useEffect(() => () => segments.forEach((s) => s.geo.dispose()), [segments]);
  const click = onClick
    ? (e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.delta <= 5) onClick(e);
      }
    : blockClicks
    ? (e: ThreeEvent<MouseEvent>) => e.stopPropagation()
    : undefined;
  return (
    <>
      {(wall.glass || !!wall.windows?.length) && (
        <Glazing
          wall={wall}
          walls={walls}
          width={width}
          height={height}
          selected={selected}
          onClick={click}
        />
      )}
      {segments.map((s, i) => (
        <mesh
          key={i}
          userData={{ wallId: wall.id }}
          geometry={s.geo}
          material={wall.front || wall.back ? materials : materials[0]}
          position={[s.x, s.y, s.z]}
          rotation={[0, s.rotation, 0]}
          castShadow
          receiveShadow
          onPointerOver={
            onClick
              ? (e) => {
                  e.stopPropagation();
                  setHover(true);
                }
              : undefined
          }
          onPointerOut={onClick ? () => setHover(false) : undefined}
          onClick={click}
        />
      ))}
    </>
  );
}
