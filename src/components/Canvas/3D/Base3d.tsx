import { useLayoutEffect, useRef } from 'react';
import * as THREE from 'three';
import { useLoader, useThree } from '@react-three/fiber';
import { floorMaterials, FLOOR_TEXTURE_SIZE } from '../../../utils/textures.ts';

export default function Base3d({
  width,
  height,
  floorTextureId,
  x = 0,
  z = 0,
}: {
  width: number;
  height: number;
  floorTextureId: string;
  x?: number;
  z?: number;
}) {
  const meshRef = useRef<THREE.Mesh>(null!);
  const material = floorMaterials[floorTextureId] ?? floorMaterials['1'];
  const texture = useLoader(THREE.TextureLoader, material.url);
  const gl = useThree((state) => state.gl);

  useLayoutEffect(() => {
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy());
    texture.needsUpdate = true;
  }, [gl, texture]);

  useLayoutEffect(() => {
    const { position, uv } = meshRef.current.geometry.attributes;
    // Measure both axes in meters so boards and tiles stay square when
    // resizing a rectangular gallery. Anchor the pattern at the center.
    for (let i = 0; i < position.count; i++) {
      uv.setXY(
        i,
        (position.getX(i) + x) / FLOOR_TEXTURE_SIZE,
        (position.getY(i) - z) / FLOOR_TEXTURE_SIZE,
      );
    }
    uv.needsUpdate = true;
  }, [width, height, x, z]);

  return (
    <mesh position={[x, 0, z]} receiveShadow ref={meshRef} rotation={[Math.PI * 1.5, 0, 0]}>
      <planeGeometry args={[width, height]} />
      <meshStandardMaterial
        side={THREE.DoubleSide}
        roughness={material.roughness}
        metalness={0}
        map={texture}
      />
    </mesh>
  );
}
