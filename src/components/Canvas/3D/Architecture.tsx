import { useLoader } from '@react-three/fiber';
import { getTexture, wallTextureMap, WALL_TEXTURE_SIZE } from '../../../utils/textures.ts';
import { useMemo, useEffect } from 'react';
import {
  DoubleSide,
  ExtrudeGeometry,
  Shape,
  TextureLoader,
  RepeatWrapping,
  SRGBColorSpace,
} from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { finishes, type Curve } from '../../../utils/architecture.ts';
import { wallBasis } from '../../../utils/artworkGeometry.ts';
import type { TWall } from '../../../utils/types.ts';
import { solidIntervals } from '../../../utils/wallGeometry.ts';
import SurfaceMaterial from './SurfaceMaterial.tsx';

function Glass({ selected = false }: { selected?: boolean }) {
  return (
    <meshStandardMaterial
      side={DoubleSide}
      color={selected ? '#57aab7' : '#9eced4'}
      transparent
      opacity={selected ? 0.48 : 0.19}
      roughness={0.14}
      depthWrite={false}
    />
  );
}
const metal = '#3b4848';
export function Glazing({
  wall,
  walls,
  width,
  height,
  selected,
  onClick,
}: {
  wall: TWall;
  walls: Record<string, TWall>;
  width: number;
  height: number;
  selected: boolean;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
}) {
  const t = wallBasis(wall);
  const frames = wall.glass
    ? solidIntervals(wall, walls).map((span) => ({ ...span, sill: 0, top: wall.height ?? 2.25 }))
    : wall.windows;
  return (
    <group
      position={[wall.line.start.x - width / 2, 0, wall.line.start.y - height / 2]}
      rotation={[0, -Math.atan2(t.z, t.x), 0]}
      onClick={onClick}
    >
      {frames?.map(({ start, end, top, sill }, i) => {
        const w = end - start,
          h = top - sill,
          depth = wall.glass
            ? Math.min(0.1, wall.thickness ?? 0.25)
            : (wall.thickness ?? 0.25) + 0.024;
        const count = Math.ceil(w / (wall.glass ? 1.6 : 1.15));
        return (
          <group key={i} position={[(start + end) / 2, (sill + top) / 2, 0]}>
            <mesh userData={{ wallId: wall.id, glazing: wall.glass ? 'partition' : 'window' }}>
              <planeGeometry args={[w, h]} />
              <Glass selected={selected} />
            </mesh>
            {[-1, 1].map((side) => (
              <mesh key={side} position={[0, side * (h / 2 - 0.026), 0]} castShadow receiveShadow>
                <boxGeometry args={[w, 0.052, depth]} />
                <SurfaceMaterial color={metal} />
              </mesh>
            ))}
            {Array.from({ length: count + 1 }, (_, j) => {
              const outside = j === 0 || j === count;
              return (
                <mesh key={'post' + j} position={[(w - 0.04) * (j / count - 0.5), 0, 0]} castShadow>
                  <boxGeometry
                    args={[outside ? 0.04 : 0.024, h - 0.104, outside ? depth : 0.036]}
                  />
                  <SurfaceMaterial color={metal} />
                </mesh>
              );
            })}
            {wall.glass && (
              <mesh position={[0, 0, 0.001]}>
                <planeGeometry args={[w, 0.055]} />
                <meshBasicMaterial
                  side={DoubleSide}
                  color="#f0faf8"
                  transparent
                  opacity={0.62}
                  depthWrite={false}
                />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
}

function CurveFinish({ id }: { id: string }) {
  const map = useLoader(TextureLoader, getTexture(wallTextureMap, id));
  useEffect(() => {
    map.wrapS = map.wrapT = RepeatWrapping;
    map.colorSpace = SRGBColorSpace;
    map.needsUpdate = true;
  }, [map]);
  return <SurfaceMaterial map={map} roughness={0.91} />;
}
export function CurvedWall({ curve: c, onClick }: { curve: Curve; onClick?: () => void }) {
  const geometry = useMemo(() => {
    // Extrude the annular sector, then rotate its extrusion axis into world Y.
    const start = (-c.start * Math.PI) / 180,
      end = (-(c.start + c.sweep) * Math.PI) / 180;
    const shape = new Shape();
    shape.absarc(0, 0, c.radius + c.thickness / 2, start, end, true);
    shape.absarc(0, 0, c.radius - c.thickness / 2, end, start, false);
    shape.closePath();
    const geo = new ExtrudeGeometry(shape, {
      depth: 1,
      bevelEnabled: false,
      curveSegments: Math.ceil(c.sweep / 4),
    });
    geo.rotateX(-Math.PI / 2);
    // Unwrap the two faces by arc length. Place the angular seam outside the sweep.
    const { position, normal, uv } = geo.attributes;
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        z = position.getZ(i),
        r = Math.hypot(x, z);
      if (Math.abs(normal.getY(i)) > 0.5) {
        uv.setXY(i, x / WALL_TEXTURE_SIZE, z / WALL_TEXTURE_SIZE);
        continue;
      }
      const radial = (normal.getX(i) * x + normal.getZ(i) * z) / r;
      const delta = Math.atan2(z, x) + (start + end) / 2;
      const along = Math.atan2(Math.sin(delta), Math.cos(delta)) * r;
      if (Math.abs(radial) > 0.5)
        normal.setXYZ(i, (Math.sign(radial) * x) / r, 0, (Math.sign(radial) * z) / r);
      uv.setXY(
        i,
        (Math.abs(radial) > 0.5 ? along : r) / WALL_TEXTURE_SIZE,
        (position.getY(i) * c.height) / WALL_TEXTURE_SIZE,
      );
    }
    return geo;
  }, [c]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const glass = c.finish === 'glass';
  return (
    <group
      position={[c.x, 0, c.z]}
      onClick={(e) => {
        e.stopPropagation();
        if (e.delta <= 5) onClick?.();
      }}
    >
      <mesh
        geometry={geometry}
        scale={[1, c.height, 1]}
        userData={{ curve: c.id }}
        castShadow={!glass}
        receiveShadow
      >
        {glass ? <Glass /> : <CurveFinish id={finishes[c.finish]!} />}
      </mesh>
      {glass &&
        [0, c.height - 0.055].map((y) => (
          <mesh key={y} geometry={geometry} scale={[1, 0.055, 1]} position={[0, y, 0]} castShadow>
            <SurfaceMaterial color={metal} />
          </mesh>
        ))}
    </group>
  );
}
