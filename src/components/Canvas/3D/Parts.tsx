import { RoundedBox } from '@react-three/drei';
import { CatmullRomCurve3, Quaternion, Vector3 } from 'three';
import SurfaceMaterial from './SurfaceMaterial.tsx';

export type Triple = [number, number, number];
type Part = { at: Triple; color: string; metal?: number };
export function Block({
  at,
  size,
  color,
  round,
  metal = 0,
}: Part & { size: Triple; round?: number }) {
  const surface = (
    <SurfaceMaterial color={color} metalness={metal} roughness={metal ? 0.34 : 0.75} />
  );
  return round ? (
    <RoundedBox position={at} args={size} radius={round} smoothness={2} castShadow receiveShadow>
      {surface}
    </RoundedBox>
  ) : (
    <mesh position={at} castShadow receiveShadow>
      <boxGeometry args={size} />
      {surface}
    </mesh>
  );
}
export function Drum({
  at,
  r,
  h,
  color,
  base = r,
  metal = 0,
}: Part & { r: number; h: number; base?: number }) {
  return (
    <mesh position={at} castShadow receiveShadow>
      <cylinderGeometry args={[r, base, h, 32]} />
      <SurfaceMaterial color={color} metalness={metal} roughness={metal ? 0.32 : 0.68} />
    </mesh>
  );
}
export function Oval({ at, size, color, metal = 0 }: Part & { size: Triple }) {
  return (
    <mesh position={at} scale={size} castShadow receiveShadow>
      <sphereGeometry args={[1, 24, 16]} />
      <SurfaceMaterial color={color} metalness={metal} roughness={0.5} />
    </mesh>
  );
}
export function Rod({
  a,
  b,
  r,
  color,
  metal = 0,
}: {
  a: Triple;
  b: Triple;
  r: number;
  color: string;
  metal?: number;
}) {
  const from = new Vector3(...a),
    d = new Vector3(...b).sub(from),
    length = d.length();
  const center = from.addScaledVector(d, 0.5);
  return (
    <mesh
      position={center}
      quaternion={new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize())}
      castShadow
    >
      <cylinderGeometry args={[r, r, length, 12]} />
      <SurfaceMaterial color={color} metalness={metal} roughness={0.45} />
    </mesh>
  );
}
export function Pipe({
  points,
  r,
  color,
  metal = 0,
}: {
  points: Triple[];
  r: number;
  color: string;
  metal?: number;
}) {
  const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  return (
    <mesh castShadow receiveShadow>
      <tubeGeometry args={[path, 32, r, 10, false]} />
      <SurfaceMaterial color={color} metalness={metal} roughness={0.42} />
    </mesh>
  );
}
