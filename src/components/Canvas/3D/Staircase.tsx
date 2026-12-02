import { STAIR_RUN, STAIR_WIDTH, stairPath, type Stair } from '../../../utils/floors.ts';

export default function Staircase({
  stair,
  rise,
  width,
  height,
}: {
  stair: Stair;
  rise: number;
  width: number;
  height: number;
}) {
  const { start } = stairPath(stair, width, height);
  const steps = Math.ceil(rise / 0.18),
    tread = STAIR_RUN / steps,
    lift = rise / steps;
  return (
    <group
      position={[start.x, 0, start.z]}
      rotation={[0, stair.axis === 'z' ? -Math.PI / 2 : 0, 0]}
    >
      {Array.from({ length: steps }, (_, i) => (
        <mesh
          key={i}
          position={[(i + 0.5) * tread, (i + 1) * lift - 0.075, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[tread + 0.012, 0.15, STAIR_WIDTH]} />
          <meshStandardMaterial color="#b39775" roughness={0.8} />
        </mesh>
      ))}
      <mesh position={[0, rise + 0.9, 0]}>
        <boxGeometry args={[0.055, 0.065, STAIR_WIDTH]} />
        <meshStandardMaterial color="#584d3e" />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[0, 0, side * (STAIR_WIDTH / 2 - 0.025)]}>
          <mesh position={[STAIR_RUN / 2, rise + 0.9, 0]}>
            <boxGeometry args={[STAIR_RUN, 0.065, 0.055]} />
            <meshStandardMaterial color="#584d3e" />
          </mesh>
          {[0, 0.5].map((t) => (
            <mesh key={'guard' + t} position={[t * STAIR_RUN, rise + 0.45, 0]}>
              <boxGeometry args={[0.045, 0.9, 0.045]} />
              <meshStandardMaterial color="#504b42" />
            </mesh>
          ))}
          {[0, 0.5, 1].map((t) => (
            <mesh key={t} position={[t * STAIR_RUN, t * rise + 0.43, 0]}>
              <boxGeometry args={[0.045, 0.86, 0.045]} />
              <meshStandardMaterial color="#504b42" />
            </mesh>
          ))}
          {[0.86, -0.07].map((y) => (
            <mesh
              key={y}
              position={[STAIR_RUN / 2, rise / 2 + y, 0]}
              rotation={[0, 0, Math.atan2(rise, STAIR_RUN)]}
            >
              <boxGeometry args={[Math.hypot(STAIR_RUN, rise), y > 0 ? 0.065 : 0.15, 0.065]} />
              <meshStandardMaterial color="#584d3e" />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
