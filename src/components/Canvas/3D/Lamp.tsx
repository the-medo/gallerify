import { pivotY } from '../../../utils/furnishing.ts';
import { useMemo } from 'react';
import { Color, DoubleSide, MathUtils, Object3D } from 'three';
import { directional, overhead, type Furnishing } from '../../../lib/experience.ts';
import { models } from '../../../lib/models.ts';
import { Block, Drum, Pipe, Rod, type Triple } from './Parts.tsx';

const brass = '#bd9655',
  cord = '#352f2b';
export default function Lamp({ item, height }: { item: Furnishing; height: number }) {
  const target = useMemo(() => new Object3D(), []);
  const { kind, lamp } = item;
  if (!lamp) return null;
  const finish = item.finish ?? models[kind].finish;
  const intensity = lamp.on ? lamp.power : 0;
  const drop = lamp.drop ?? 0;
  const source = {
    castShadow: lamp.shadows !== false && intensity > 0,
    'shadow-mapSize-width': directional(kind) ? 512 : 256,
    'shadow-mapSize-height': directional(kind) ? 512 : 256,
    'shadow-camera-near': 0.07,
    'shadow-normalBias': 0.014,
    'shadow-bias': -0.00045,
    intensity,
    color: lamp.color,
    distance: lamp.range,
    decay: 2,
    userData: { lampId: item.id },
  };
  const glow = intensity ? (
    <meshBasicMaterial
      side={DoubleSide}
      color={new Color(lamp.color).multiplyScalar(
        Math.min(1.7, 0.45 + Math.sqrt(intensity) * 0.32),
      )}
      toneMapped={false}
    />
  ) : (
    <meshStandardMaterial side={DoubleSide} color="#c7c1af" roughness={0.38} />
  );
  const light = (position: Triple) => <pointLight position={position} {...source} />;
  const canopy = <Drum at={[0, -0.025, 0]} r={0.09} h={0.05} color={finish} metal={0.5} />;
  function body() {
    switch (kind) {
      case 'tripod':
        return (
          <>
            {[0, 1, 2].map((n) => (
              <group key={n} rotation-y={(n * Math.PI * 2) / 3}>
                <Rod a={[0, 0.009, 0.33]} b={[0, 1.37, -0.055]} r={0.024} color={finish} />
                <Drum at={[0, 0.02, 0.33]} r={0.028} h={0.04} color={brass} metal={0.5} />
              </group>
            ))}
            <Drum at={[0, 1.25, 0]} r={0.074} h={0.13} color={brass} metal={0.6} />
            <mesh position-y={1.51}>
              <cylinderGeometry args={[0.27, 0.36, 0.4, 48, 1, true]} />
              {glow}
            </mesh>
            {[1.31, 1.71].map((y, i) => (
              <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
                <torusGeometry args={[i ? 0.27 : 0.36, 0.009, 8, 48]} />
                <meshStandardMaterial color={finish} />
              </mesh>
            ))}
            {light([0, 1.49, 0])}
          </>
        );
      case 'arcLamp':
        return (
          <>
            <Drum at={[-0.42, 0.04, 0]} r={0.245} h={0.08} color="#b4a893" />
            <Drum at={[-0.42, 0.095, 0]} r={0.082} h={0.03} color={finish} metal={0.5} />
            <Pipe
              points={[
                [-0.42, 0.1, 0],
                [-0.42, 1.37, 0],
                [-0.3, 1.78, 0],
                [0.05, 1.955, 0],
                [0.36, 1.88, 0],
                [0.43, 1.69, 0],
              ]}
              r={0.019}
              color={finish}
              metal={0.55}
            />
            <Drum at={[0.43, 1.7, 0]} r={0.05} h={0.09} color={brass} />
            <mesh position={[0.43, 1.47, 0]} castShadow>
              <sphereGeometry args={[0.235, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial
                color={finish}
                metalness={0.4}
                roughness={0.23}
                side={DoubleSide}
              />
            </mesh>
            <mesh position={[0.43, 1.465, 0]}>
              <cylinderGeometry args={[0.23, 0.23, 0.012, 32]} />
              {glow}
            </mesh>
            {light([0.43, 1.43, 0])}
          </>
        );
      case 'lantern':
        return (
          <>
            {[0.045, 0.545].map((y) => (
              <Block
                key={y}
                at={[0, y, 0]}
                size={[0.4, 0.09, 0.4]}
                round={0.018}
                color={finish}
                metal={0.45}
              />
            ))}
            {[-0.17, 0.17].flatMap((x) =>
              [-0.17, 0.17].map((z) => (
                <Block
                  key={x + ',' + z}
                  at={[x, 0.3, z]}
                  size={[0.026, 0.43, 0.026]}
                  color={finish}
                />
              )),
            )}
            <mesh position-y={0.59}>
              <torusGeometry args={[0.092, 0.012, 8, 28, Math.PI]} />
              <meshStandardMaterial color={brass} />
            </mesh>
            <mesh position-y={0.29}>
              <cylinderGeometry args={[0.112, 0.112, 0.38, 24]} />
              {glow}
            </mesh>
            {light([0, 0.31, 0])}
          </>
        );
      case 'pendant':
        return (
          <>
            {canopy}
            <Drum at={[0, -0.11 - drop / 2, 0]} r={0.01} h={0.18 + drop} color={cord} />
            <Drum
              at={[0, -0.175 - drop, 0]}
              r={0.058}
              base={0.087}
              h={0.075}
              color={finish}
              metal={0.55}
            />
            <mesh position-y={-0.36 - drop}>
              <sphereGeometry args={[0.185, 40, 28]} />
              {glow}
            </mesh>
            {light([0, -0.36 - drop, 0])}
          </>
        );
      case 'ring':
        return (
          <>
            {canopy}
            {[0, 1, 2].map((n) => (
              <group key={n} rotation-y={(n * Math.PI * 2) / 3}>
                <Rod a={[0, -0.04, 0.05]} b={[0, -0.38 - drop, 0.535]} r={0.006} color={cord} />
              </group>
            ))}
            <mesh position-y={-0.38 - drop} rotation-x={Math.PI / 2}>
              <torusGeometry args={[0.535, 0.043, 12, 64]} />
              <meshStandardMaterial metalness={0.58} roughness={0.32} color={finish} />
            </mesh>
            <mesh position-y={-0.417 - drop} rotation-x={Math.PI / 2}>
              <torusGeometry args={[0.535, 0.026, 10, 64]} />
              {glow}
            </mesh>
            {light([0, -0.445 - drop, 0])}
          </>
        );
      case 'linear':
        return (
          <>
            {[-0.61, 0.61].map((x) => (
              <group key={x}>
                <Drum at={[x, -0.021, 0]} r={0.053} h={0.042} color={finish} />
                <Drum at={[x, -0.2 - drop / 2, 0]} r={0.006} h={0.33 + drop} color={cord} />
              </group>
            ))}
            <Block
              at={[0, -0.365 - drop, 0]}
              size={[1.54, 0.085, 0.17]}
              round={0.019}
              color={finish}
              metal={0.4}
            />
            <mesh position-y={-0.409 - drop}>
              <boxGeometry args={[1.48, 0.028, 0.125]} />
              {glow}
            </mesh>
            {light([0, -0.43 - drop, 0])}
          </>
        );
    }
  }
  const up = kind === 'uplight';
  return (
    <group position-y={overhead(kind) ? height : 0}>
      {directional(kind) ? (
        <>
          {up ? (
            <Drum at={[0, 0.031, 0]} r={0.2} base={0.24} h={0.062} color={finish} metal={0.4} />
          ) : (
            <Block at={[0, -0.037, 0]} size={[0.84, 0.074, 0.112]} color={finish} round={0.01} />
          )}
          <group
            position-y={pivotY(item)}
            rotation={[
              up ? Math.PI - MathUtils.degToRad(lamp.tilt) : MathUtils.degToRad(lamp.tilt),
              -MathUtils.degToRad(lamp.yaw),
              0,
              'YXZ',
            ]}
          >
            <Drum at={[0, 0.015, 0]} r={0.104} h={0.284} color={finish} metal={0.35} />
            <Drum at={[0, -0.122, 0]} r={0.106} h={0.028} color={brass} metal={0.5} />
            <mesh position-y={-0.138}>
              <cylinderGeometry args={[0.094, 0.094, 0.01, 32]} />
              {glow}
            </mesh>
            <spotLight
              {...source}
              position={[0, -0.145, 0]}
              angle={MathUtils.degToRad(lamp.beam)}
              penumbra={0.45}
              target={target}
            />
            <primitive object={target} position={[0, -1, 0]} />
          </group>
          <group rotation-y={-MathUtils.degToRad(lamp.yaw)}>
            {[-0.123, 0.123].map((x) => (
              <Rod
                key={x}
                a={[x, up ? 0.055 : -0.06, 0]}
                b={[x, pivotY(item), 0]}
                r={0.018}
                color={finish}
              />
            ))}
            <Rod a={[-0.14, pivotY(item), 0]} b={[0.14, pivotY(item), 0]} r={0.023} color={brass} />
          </group>
        </>
      ) : (
        body()
      )}
    </group>
  );
}
